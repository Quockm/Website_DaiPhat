"use server";

import crypto from "crypto";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { getSession, requireRoles } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import {
  createEmptyStagesRecord,
  type CourseScheduleMeta,
  type JourneyCampaignType,
  type JourneyCellState,
  type JourneyStageConfig,
  type JourneyStageNumber,
  type JourneyStudentRow,
} from "@/lib/zalo-journey-types";

const MASKED_ZALO_SECRET = "••••••••••••";

// Khóa đồng bộ trong bộ nhớ để tránh 2 request gọi refresh_token cùng lúc
let refreshInFlight: Promise<{
  success: boolean;
  accessToken?: string;
  refreshToken?: string;
  lastRefresh?: string;
  expiresAt?: string;
  error?: string;
}> | null = null;

// Bộ nhớ đệm metadata tham số của từng Template ZNS trong 30 phút để gửi hàng loạt tốc độ cao
const templateMetaCache = new Map<
  string,
  {
    fetchedAt: number;
    templateName: string;
    status: string;
    listParams: Array<{
      name: string;
      require: boolean;
      type: string;
      maxLength: number;
      minLength: number;
    }>;
  }
>();

async function ensureZaloSchema(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF COL_LENGTH('ZaloZNS_Config', 'OAuthCodeVerifier') IS NULL
      ALTER TABLE ZaloZNS_Config ADD OAuthCodeVerifier NVARCHAR(255) NULL;
    IF COL_LENGTH('ZaloZNS_Config', 'OAuthRedirectUri') IS NULL
      ALTER TABLE ZaloZNS_Config ADD OAuthRedirectUri NVARCHAR(500) NULL;
    IF COL_LENGTH('ZaloZNS_Config', 'TokenExpiresAt') IS NULL
      ALTER TABLE ZaloZNS_Config ADD TokenExpiresAt DATETIME NULL;
    IF COL_LENGTH('ZaloZNS_Config', 'TemplateID_Admission') IS NULL
      ALTER TABLE ZaloZNS_Config ADD TemplateID_Admission NVARCHAR(50) NULL;
    IF COL_LENGTH('ZaloZNS_Config', 'TemplateID_Exam_SH') IS NULL
      ALTER TABLE ZaloZNS_Config ADD TemplateID_Exam_SH NVARCHAR(50) NULL;
    IF COL_LENGTH('ZaloZNS_Config', 'TemplateID_Exam_TN') IS NULL
      ALTER TABLE ZaloZNS_Config ADD TemplateID_Exam_TN NVARCHAR(50) NULL;
    IF COL_LENGTH('ZaloZNS_Config', 'TemplateID_SaHinh') IS NULL
      ALTER TABLE ZaloZNS_Config ADD TemplateID_SaHinh NVARCHAR(50) NULL;

    IF COL_LENGTH('ZaloZNS_Queue', 'TemplateID') IS NULL
      ALTER TABLE ZaloZNS_Queue ADD TemplateID NVARCHAR(50) NULL;
    IF COL_LENGTH('ZaloZNS_Queue', 'CampaignType') IS NULL
      ALTER TABLE ZaloZNS_Queue ADD CampaignType NVARCHAR(50) NULL;
    IF COL_LENGTH('ZaloZNS_Queue', 'TeacherName') IS NULL
      ALTER TABLE ZaloZNS_Queue ADD TeacherName NVARCHAR(255) NULL;
    IF COL_LENGTH('ZaloZNS_Queue', 'PayloadJson') IS NULL
      ALTER TABLE ZaloZNS_Queue ADD PayloadJson NVARCHAR(MAX) NULL;
    IF COL_LENGTH('ZaloZNS_Queue', 'ErrorDetail') IS NULL
      ALTER TABLE ZaloZNS_Queue ADD ErrorDetail NVARCHAR(MAX) NULL;
    IF COL_LENGTH('ZaloZNS_Queue', 'JourneyKey') IS NULL
      ALTER TABLE ZaloZNS_Queue ADD JourneyKey NVARCHAR(100) NULL;

    IF COL_LENGTH('ZaloZNS_History', 'PayloadJson') IS NULL
      ALTER TABLE ZaloZNS_History ADD PayloadJson NVARCHAR(MAX) NULL;

    IF OBJECT_ID('ZaloZNS_ImportBatches', 'U') IS NULL
    BEGIN
      CREATE TABLE ZaloZNS_ImportBatches (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        ModuleType NVARCHAR(50) NOT NULL,
        BatchLabel NVARCHAR(255) NOT NULL,
        RowsJson NVARCHAR(MAX) NOT NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END

    IF OBJECT_ID('dbo.ZaloZNS_CourseJourney', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.ZaloZNS_CourseJourney (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        CourseKey NVARCHAR(100) NOT NULL UNIQUE,
        CourseName NVARCHAR(255) NOT NULL,
        Hang NVARCHAR(50) NULL,
        PresetType NVARCHAR(30) NULL,
        StagesConfigJson NVARCHAR(MAX) NOT NULL,
        ManualBC1Verified BIT NOT NULL DEFAULT 0,
        ManualCardsVerified BIT NOT NULL DEFAULT 0,
        UpdatedBy NVARCHAR(150) NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END
  `);

  // Gán giá trị mặc định cho các mẫu ZNS chuẩn của Đại Phát nếu đang trống (và nâng cấp 587059 -> 591410)
  await pool.request().query(`
    UPDATE ZaloZNS_Config
    SET TemplateID_Admission = CASE WHEN ISNULL(LTRIM(RTRIM(TemplateID_Admission)), N'') = N'' THEN N'631653' ELSE TemplateID_Admission END,
        TemplateID_Oto = CASE WHEN ISNULL(LTRIM(RTRIM(TemplateID_Oto)), N'') = N'' THEN N'592002' ELSE TemplateID_Oto END,
        TemplateID_Oto_Stage2 = CASE WHEN ISNULL(LTRIM(RTRIM(TemplateID_Oto_Stage2)), N'') = N'' THEN N'591528' ELSE TemplateID_Oto_Stage2 END,
        TemplateID_SaHinh = CASE WHEN ISNULL(LTRIM(RTRIM(TemplateID_SaHinh)), N'') = N'' THEN N'681215' ELSE TemplateID_SaHinh END,
        TemplateID_Exam_TN = CASE WHEN ISNULL(LTRIM(RTRIM(TemplateID_Exam_TN)), N'') = N'' THEN N'681200' ELSE TemplateID_Exam_TN END,
        TemplateID_Exam_SH = CASE WHEN ISNULL(LTRIM(RTRIM(TemplateID_Exam_SH)), N'') IN (N'', N'587059') THEN N'591410' ELSE TemplateID_Exam_SH END,
        TemplateID_Moto = CASE WHEN ISNULL(LTRIM(RTRIM(TemplateID_Moto)), N'') = N'' THEN N'591410' ELSE TemplateID_Moto END
  `);
}

function explainZaloOAuthError(data: any): string {
  const code = data?.error;
  const name = data?.error_name || "";
  const desc = data?.error_description || data?.message || "";

  if (
    code === -14014 ||
    /invalid refresh token/i.test(name) ||
    /invalid refresh token/i.test(desc)
  ) {
    return "Refresh Token hiện tại đã hết hiệu lực hoặc đã bị sử dụng trước đó (Mã -14014). Vui lòng cấp lại quyền OAuth v4 tại trang Cấu hình API.";
  }
  if (code === -14002 || /invalid app/i.test(name)) {
    return `App ID không hợp lệ hoặc ứng dụng trên Zalo Developers chưa kích hoạt (Mã ${code}: ${name || desc}).`;
  }
  if (code === -14004 || /secret/i.test(name) || /secret/i.test(desc)) {
    return `Khóa bí mật (Secret Key) của ứng dụng không chính xác (Mã ${code}: ${name || desc}).`;
  }
  if (
    code === -14005 ||
    (/code/i.test(name) && /expired|invalid/i.test(name + " " + desc))
  ) {
    return `Authorization Code không hợp lệ hoặc đã quá hạn 10 phút (Mã ${code}). Hãy mở lại trang cấp quyền để lấy mã mới.`;
  }
  if (code === -14019 || /code_verifier|code_challenge/i.test(name + " " + desc)) {
    return `Không khớp mã bảo mật PKCE code_verifier / redirect_uri (Mã ${code}: ${name || desc}).`;
  }
  return `Lỗi từ Zalo OAuth${code ? ` (Mã ${code})` : ""}: ${desc || name || "Phản hồi không hợp lệ"}`;
}

function createPkcePair() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.randomBytes(43);
  let codeVerifier = "";
  for (let i = 0; i < 43; i++) {
    codeVerifier += chars[bytes[i] % chars.length];
  }
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier, "ascii")
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  return { codeVerifier, codeChallenge };
}

function normalizeDateForZalo(val: any): string {
  const raw = String(val ?? "").trim();
  if (!raw) return "";
  // Nếu có kèm giờ ở trước (VD: "06:30 15/08/2026") mà Zalo yêu cầu kiểu DATE -> tách phần ngày dd/mm/yyyy
  const matchDmy = raw.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (matchDmy) {
    return `${matchDmy[1].padStart(2, "0")}/${matchDmy[2].padStart(2, "0")}/${matchDmy[3]}`;
  }
  const matchYmd = raw.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (matchYmd) {
    return `${matchYmd[3].padStart(2, "0")}/${matchYmd[2].padStart(2, "0")}/${matchYmd[1]}`;
  }
  return raw;
}

function resolveAliasValue(rawMap: Record<string, any>, paramName: string): any {
  if (rawMap[paramName] !== undefined && rawMap[paramName] !== null && String(rawMap[paramName]).trim() !== "") {
    return rawMap[paramName];
  }
  const aliasGroups: Record<string, string[]> = {
    ten_hoc_vien: ["ho_ten", "student_name", "name"],
    ho_ten: ["ten_hoc_vien", "student_name", "name"],
    ten_khoa_hoc: ["khoa_hoc", "course_name", "ma_khoa"],
    khoa_hoc: ["ten_khoa_hoc", "course_name", "ma_khoa"],
    hang: ["hang_gplx", "hang_dao_tao", "course_type"],
    hang_gplx: ["hang", "hang_dao_tao", "course_type"],
    hang_dao_tao: ["hang", "hang_gplx", "course_type"],
    ngay_bat_dau: ["ngay_khai_giang", "khai_giang"],
    ngay_khai_giang: ["ngay_bat_dau", "khai_giang"],
    ngay_ket_thuc: ["ngay_be_giang", "be_giang"],
    ngay_be_giang: ["ngay_ket_thuc", "be_giang"],
    ngay_thi_sat_hach: ["ngay_thi", "ky_sat_hach", "thoi_gian_tap_trung"],
    ky_sat_hach: ["ngay_thi_sat_hach", "ngay_thi"],
    ma_ho_so: ["ma_dk", "cccd"],
    so_bao_danh: ["sbd"],
    sbd: ["so_bao_danh"],
    tu_ngay: ["ngay_bat_dau", "ngay_khai_giang"],
    den_ngay: ["ngay_ket_thuc", "ngay_be_giang"],
    ngay_thi: ["ngay_thi_sat_hach", "ky_sat_hach"],
    gio_tap_trung: ["thoi_gian_tap_trung"],
    noi_dung_tn: ["noi_dung_sh", "noi_dung"],
  };

  const candidates = aliasGroups[paramName] || [];
  for (const key of candidates) {
    if (rawMap[key] !== undefined && rawMap[key] !== null && String(rawMap[key]).trim() !== "") {
      return rawMap[key];
    }
  }
  return rawMap[paramName] ?? "";
}

/**
 * Lấy metadata tham số thực tế của Template từ Zalo API (có cache 30 phút)
 */
export async function inspectZaloTemplateParams(templateId: string) {
  const cleanId = (templateId || "").trim();
  if (!cleanId) return { success: false, error: "Chưa nhập Template ID." };

  const cached = templateMetaCache.get(cleanId);
  if (cached && Date.now() - cached.fetchedAt < 30 * 60 * 1000) {
    return {
      success: true,
      templateName: cached.templateName,
      status: cached.status,
      listParams: cached.listParams,
    };
  }

  const valid = await getValidZaloAccessToken();
  if (!valid.token) {
    return { success: false, error: valid.error || "Chưa có Access Token Zalo OA." };
  }

  try {
    let token = valid.token;
    let res = await fetch(
      `https://business.openapi.zalo.me/template/info/v2?template_id=${encodeURIComponent(cleanId)}`,
      { headers: { access_token: token }, cache: "no-store" }
    );
    let data = await res.json();

    if (data.error === -216 || data.error === -124) {
      const refreshed = await refreshZaloToken();
      if (refreshed.success && refreshed.accessToken) {
        token = refreshed.accessToken;
        res = await fetch(
          `https://business.openapi.zalo.me/template/info/v2?template_id=${encodeURIComponent(cleanId)}`,
          { headers: { access_token: token }, cache: "no-store" }
        );
        data = await res.json();
      }
    }

    if (data.error === 0 && data.data) {
      const meta = {
        fetchedAt: Date.now(),
        templateName: data.data.templateName || "",
        status: data.data.status || "",
        listParams: Array.isArray(data.data.listParams) ? data.data.listParams : [],
      };
      templateMetaCache.set(cleanId, meta);
      return {
        success: true,
        templateName: meta.templateName,
        status: meta.status,
        listParams: meta.listParams,
      };
    }

    return {
      success: false,
      error: `Lỗi Zalo (Mã ${data.error}): ${data.message || "Không đọc được mẫu"}`,
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Chuẩn hóa đối tượng template_data khớp chính xác kiểu DATE / NUMBER / maxLength của mẫu ZNS
 */
export async function buildSanitizedTemplateData(
  templateId: string,
  rawTemplateData: Record<string, any>
): Promise<Record<string, any>> {
  const meta = await inspectZaloTemplateParams(templateId);
  if (!meta.success || !meta.listParams || meta.listParams.length === 0) {
    return rawTemplateData;
  }

  const sanitized: Record<string, any> = {};
  for (const p of meta.listParams) {
    let val = resolveAliasValue(rawTemplateData, p.name);
    if (p.type === "DATE") {
      val = normalizeDateForZalo(val);
    } else if (p.type === "NUMBER") {
      val = String(val ?? "").replace(/[^\d.-]/g, "") || "0";
    } else {
      let str = String(val ?? "").trim();
      if (p.maxLength && p.maxLength > 0 && str.length > p.maxLength) {
        str = str.slice(0, p.maxLength).trim();
      }
      val = str;
    }
    sanitized[p.name] = val;
  }
  return sanitized;
}

function isMaskedSecretValue(val?: string | null): boolean {
  const s = (val || "").trim();
  return s === MASKED_ZALO_SECRET || s.includes("•");
}

function sanitizeAsciiToken(val?: string | null): string {
  const trimmed = String(val || "").trim();
  if (!trimmed || isMaskedSecretValue(trimmed)) return "";
  // Loại bỏ ký tự ẩn hoặc ký tự ngoài dải ASCII in được để tránh lỗi ByteString trong HTTP Header
  return trimmed.replace(/[^\x21-\x7E]/g, "");
}

async function getRawZaloConfigInternal() {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);
    const result = await pool
      .request()
      .query("SELECT TOP 1 * FROM ZaloZNS_Config ORDER BY ID ASC");
    const row = result.recordset[0];
    if (!row) return null;

    return {
      ID: row.ID as number,
      AppID: String(row.AppID || "").trim(),
      SecretKey: sanitizeAsciiToken(row.SecretKey),
      AccessToken: sanitizeAsciiToken(row.AccessToken),
      RefreshToken: sanitizeAsciiToken(row.RefreshToken),
      TemplateID_Moto: String(row.TemplateID_Moto || "591410"),
      TemplateID_Oto: String(row.TemplateID_Oto || "592002"),
      TemplateID_Oto_Stage2: String(row.TemplateID_Oto_Stage2 || "591528"),
      TemplateID_SaHinh: String(row.TemplateID_SaHinh || "681215"),
      TemplateID_Admission: String(row.TemplateID_Admission || "631653"),
      TemplateID_Exam_SH: String(row.TemplateID_Exam_SH || "591410"),
      TemplateID_Exam_TN: String(row.TemplateID_Exam_TN || "681200"),
      OAuthRedirectUri: String(row.OAuthRedirectUri || ""),
      TokenExpiresAt: row.TokenExpiresAt || null,
      LastRefresh: row.LastRefresh || null,
    };
  } catch (err) {
    console.error("Error fetching raw Zalo config:", err);
    return null;
  }
}

export async function getZaloConfig() {
  try {
    const session = await getSession();
    if (!session) return null;

    const raw = await getRawZaloConfigInternal();
    if (!raw) return null;

    return {
      ...raw,
      SecretKey: raw.SecretKey ? MASKED_ZALO_SECRET : "",
      AccessToken: raw.AccessToken ? MASKED_ZALO_SECRET : "",
      RefreshToken: raw.RefreshToken ? MASKED_ZALO_SECRET : "",
    };
  } catch (err) {
    console.error("Error fetching Zalo config:", err);
    return null;
  }
}

export async function updateZaloConfig(data: {
  AppID: string;
  SecretKey: string;
  AccessToken: string;
  RefreshToken: string;
  TemplateID_Moto: string;
  TemplateID_Oto: string;
  TemplateID_Oto_Stage2: string;
  TemplateID_SaHinh?: string;
  TemplateID_Admission?: string;
  TemplateID_Exam_SH?: string;
  TemplateID_Exam_TN?: string;
  OAuthRedirectUri?: string;
}) {
  try {
    await requireRoles(["Admin"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const appId = (data.AppID || "").trim();
    const rawSecretKey = (data.SecretKey || "").trim();
    const rawAccessToken = (data.AccessToken || "").trim();
    const rawRefreshToken = (data.RefreshToken || "").trim();
    const keepSecret = isMaskedSecretValue(rawSecretKey);
    const keepAccess = isMaskedSecretValue(rawAccessToken);
    const keepRefresh = isMaskedSecretValue(rawRefreshToken);
    const secretKey = keepSecret ? "" : sanitizeAsciiToken(rawSecretKey);
    const accessToken = keepAccess ? "" : sanitizeAsciiToken(rawAccessToken);
    const refreshToken = keepRefresh ? "" : sanitizeAsciiToken(rawRefreshToken);
    const tplMoto = (data.TemplateID_Moto || "591410").trim();
    const tplOto = (data.TemplateID_Oto || "592002").trim();
    const tplOto2 = (data.TemplateID_Oto_Stage2 || "591528").trim();
    const tplSaHinh = (data.TemplateID_SaHinh ?? "681215").trim();
    const tplAdm = (data.TemplateID_Admission ?? "631653").trim();
    const tplExamSh = (data.TemplateID_Exam_SH ?? "591410").trim();
    const tplExamTn = (data.TemplateID_Exam_TN ?? "681200").trim();
    const redirectUri = (data.OAuthRedirectUri || "").trim();

    const existingRes = await pool
      .request()
      .query("SELECT TOP 1 ID FROM ZaloZNS_Config ORDER BY ID ASC");

    if (existingRes.recordset.length === 0) {
      await pool
        .request()
        .input("AppID", sql.NVarChar(50), appId)
        .input("SecretKey", sql.NVarChar(255), keepSecret ? "" : secretKey)
        .input("AccessToken", sql.NVarChar(sql.MAX), keepAccess ? "" : accessToken)
        .input("RefreshToken", sql.NVarChar(sql.MAX), keepRefresh ? "" : refreshToken)
        .input("TemplateID_Moto", sql.NVarChar(50), tplMoto)
        .input("TemplateID_Oto", sql.NVarChar(50), tplOto)
        .input("TemplateID_Oto_Stage2", sql.NVarChar(255), tplOto2)
        .input("TemplateID_SaHinh", sql.NVarChar(50), tplSaHinh)
        .input("TemplateID_Admission", sql.NVarChar(50), tplAdm)
        .input("TemplateID_Exam_SH", sql.NVarChar(50), tplExamSh)
        .input("TemplateID_Exam_TN", sql.NVarChar(50), tplExamTn)
        .input("OAuthRedirectUri", sql.NVarChar(500), redirectUri || null)
        .query(`
          INSERT INTO ZaloZNS_Config
          (AppID, SecretKey, AccessToken, RefreshToken, TemplateID_Moto, TemplateID_Oto, TemplateID_Oto_Stage2, TemplateID_SaHinh, TemplateID_Admission, TemplateID_Exam_SH, TemplateID_Exam_TN, OAuthRedirectUri)
          VALUES (@AppID, @SecretKey, @AccessToken, @RefreshToken, @TemplateID_Moto, @TemplateID_Oto, @TemplateID_Oto_Stage2, @TemplateID_SaHinh, @TemplateID_Admission, @TemplateID_Exam_SH, @TemplateID_Exam_TN, @OAuthRedirectUri)
        `);
    } else {
      await pool
        .request()
        .input("ID", sql.Int, existingRes.recordset[0].ID)
        .input("AppID", sql.NVarChar(50), appId)
        .input("KeepSecret", sql.Bit, keepSecret ? 1 : 0)
        .input("SecretKey", sql.NVarChar(255), keepSecret ? "" : secretKey)
        .input("KeepAccess", sql.Bit, keepAccess ? 1 : 0)
        .input("AccessToken", sql.NVarChar(sql.MAX), keepAccess ? "" : accessToken)
        .input("KeepRefresh", sql.Bit, keepRefresh ? 1 : 0)
        .input("RefreshToken", sql.NVarChar(sql.MAX), keepRefresh ? "" : refreshToken)
        .input("TemplateID_Moto", sql.NVarChar(50), tplMoto)
        .input("TemplateID_Oto", sql.NVarChar(50), tplOto)
        .input("TemplateID_Oto_Stage2", sql.NVarChar(255), tplOto2)
        .input("TemplateID_SaHinh", sql.NVarChar(50), tplSaHinh)
        .input("TemplateID_Admission", sql.NVarChar(50), tplAdm)
        .input("TemplateID_Exam_SH", sql.NVarChar(50), tplExamSh)
        .input("TemplateID_Exam_TN", sql.NVarChar(50), tplExamTn)
        .input("OAuthRedirectUri", sql.NVarChar(500), redirectUri || null)
        .query(`
          UPDATE ZaloZNS_Config
          SET AppID = @AppID,
              SecretKey = CASE WHEN @KeepSecret = 1 THEN SecretKey ELSE @SecretKey END,
              AccessToken = CASE WHEN @KeepAccess = 1 THEN AccessToken ELSE @AccessToken END,
              RefreshToken = CASE WHEN @KeepRefresh = 1 THEN RefreshToken ELSE @RefreshToken END,
              TemplateID_Moto = @TemplateID_Moto,
              TemplateID_Oto = @TemplateID_Oto,
              TemplateID_Oto_Stage2 = @TemplateID_Oto_Stage2,
              TemplateID_SaHinh = @TemplateID_SaHinh,
              TemplateID_Admission = @TemplateID_Admission,
              TemplateID_Exam_SH = @TemplateID_Exam_SH,
              TemplateID_Exam_TN = @TemplateID_Exam_TN,
              OAuthRedirectUri = COALESCE(@OAuthRedirectUri, OAuthRedirectUri)
          WHERE ID = @ID
        `);
    }

    revalidatePath("/zalo-oa/config");
    revalidatePath("/zalo-oa/sa-hinh");
    revalidatePath("/zalo-oa/exam-reminder");
    return { success: true };
  } catch (err: any) {
    console.error("Error updating Zalo config:", err);
    return { success: false, error: err.message };
  }
}

export async function generateZaloOAuthUrl(params: {
  appId: string;
  secretKey: string;
  redirectUri: string;
}) {
  try {
    await requireRoles(["Admin"]);
  } catch (err: any) {
    return { success: false, error: err?.message || "Không có quyền thực hiện." };
  }
  const appId = (params.appId || "").trim();
  const rawSecretKey = (params.secretKey || "").trim();
  const keepSecret = isMaskedSecretValue(rawSecretKey);
  const secretKey = keepSecret ? "" : sanitizeAsciiToken(rawSecretKey);
  const redirectUri = (params.redirectUri || "").trim();

  if (!appId || (!keepSecret && !secretKey)) {
    return {
      success: false,
      error: "Vui lòng nhập đầy đủ App ID và Secret Key trước khi cấp quyền OAuth.",
    };
  }
  if (!redirectUri || !/^https:\/\//i.test(redirectUri)) {
    return {
      success: false,
      error:
        "Zalo Developers bắt buộc Callback URL phải bắt đầu bằng https:// và trùng khớp 100% với mục 'Official Account Callback Url'.",
    };
  }

  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const { codeVerifier, codeChallenge } = createPkcePair();
    const state = crypto.randomBytes(8).toString("hex");

    const existing = await pool
      .request()
      .query("SELECT TOP 1 ID FROM ZaloZNS_Config ORDER BY ID ASC");

    if (existing.recordset.length === 0) {
      await pool
        .request()
        .input("AppID", sql.NVarChar(50), appId)
        .input("SecretKey", sql.NVarChar(255), secretKey)
        .input("CodeVerifier", sql.NVarChar(255), codeVerifier)
        .input("RedirectUri", sql.NVarChar(500), redirectUri)
        .query(`
          INSERT INTO ZaloZNS_Config (AppID, SecretKey, AccessToken, RefreshToken, OAuthCodeVerifier, OAuthRedirectUri)
          VALUES (@AppID, @SecretKey, N'', N'', @CodeVerifier, @RedirectUri)
        `);
    } else {
      await pool
        .request()
        .input("ID", sql.Int, existing.recordset[0].ID)
        .input("AppID", sql.NVarChar(50), appId)
        .input("KeepSecret", sql.Bit, keepSecret ? 1 : 0)
        .input("SecretKey", sql.NVarChar(255), keepSecret ? "" : secretKey)
        .input("CodeVerifier", sql.NVarChar(255), codeVerifier)
        .input("RedirectUri", sql.NVarChar(500), redirectUri)
        .query(`
          UPDATE ZaloZNS_Config
          SET AppID = @AppID,
              SecretKey = CASE WHEN @KeepSecret = 1 THEN SecretKey ELSE @SecretKey END,
              OAuthCodeVerifier = @CodeVerifier,
              OAuthRedirectUri = @RedirectUri
          WHERE ID = @ID
        `);
    }

    const authUrl =
      `https://oauth.zaloapp.com/v4/oa/permission` +
      `?app_id=${encodeURIComponent(appId)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&code_challenge=${encodeURIComponent(codeChallenge)}` +
      `&state=${encodeURIComponent(state)}`;

    return { success: true, authUrl, codeChallenge, state };
  } catch (err: any) {
    console.error("Error generating Zalo OAuth URL:", err);
    return { success: false, error: err.message };
  }
}

export async function exchangeZaloAuthCode(rawCodeOrUrl: string) {
  try {
    await requireRoles(["Admin"]);
  } catch (err: any) {
    return { success: false, error: err?.message || "Không có quyền thực hiện." };
  }
  const input = (rawCodeOrUrl || "").trim();
  if (!input) {
    return {
      success: false,
      error: "Vui lòng dán URL trả về hoặc mã Authorization Code từ Zalo.",
    };
  }

  let authCode = input;
  if (input.includes("code=")) {
    try {
      const urlObj = input.startsWith("http")
        ? new URL(input)
        : new URL(`https://dummy.local/${input.replace(/^\?/, "?")}`);
      const extracted = urlObj.searchParams.get("code");
      if (extracted) authCode = extracted.trim();
    } catch {
      const m = input.match(/[?&]code=([^&#\s]+)/);
      if (m?.[1]) authCode = decodeURIComponent(m[1]).trim();
    }
  }

  if (!authCode) {
    return {
      success: false,
      error: "Không tìm thấy tham số 'code' trong chuỗi bạn vừa nhập.",
    };
  }

  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const cfgRes = await pool
      .request()
      .query("SELECT TOP 1 * FROM ZaloZNS_Config ORDER BY ID ASC");
    const cfg = cfgRes.recordset[0];

    if (!cfg || !cfg.AppID || !cfg.SecretKey) {
      return {
        success: false,
        error: "Thiếu App ID hoặc Secret Key trong cấu hình Zalo OA.",
      };
    }

    const body = new URLSearchParams();
    body.append("app_id", String(cfg.AppID).trim());
    body.append("code", authCode);
    body.append("grant_type", "authorization_code");
    if (cfg.OAuthCodeVerifier) {
      body.append("code_verifier", String(cfg.OAuthCodeVerifier).trim());
    }

    const res = await fetch("https://oauth.zaloapp.com/v4/oa/access_token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        secret_key: String(cfg.SecretKey).trim(),
      },
      body: body.toString(),
      cache: "no-store",
    });

    const data = await res.json();
    if (data.access_token && data.refresh_token) {
      const expiresInSec = Math.max(
        3600,
        parseInt(String(data.expires_in || "90000"), 10) || 90000
      );
      const savedRes = await pool
        .request()
        .input("ID", sql.Int, cfg.ID)
        .input("AccessToken", sql.NVarChar(sql.MAX), String(data.access_token).trim())
        .input("RefreshToken", sql.NVarChar(sql.MAX), String(data.refresh_token).trim())
        .input("ExpiresInSec", sql.Int, expiresInSec)
        .query(`
          UPDATE ZaloZNS_Config
          SET AccessToken = @AccessToken,
              RefreshToken = @RefreshToken,
              LastRefresh = GETDATE(),
              TokenExpiresAt = DATEADD(second, @ExpiresInSec, GETDATE()),
              OAuthCodeVerifier = NULL
          OUTPUT INSERTED.LastRefresh, INSERTED.TokenExpiresAt
          WHERE ID = @ID
        `);

      revalidatePath("/zalo-oa/config");
      const oaCheck = await checkZaloConnection(String(data.access_token).trim());

      return {
        success: true,
        accessToken: String(data.access_token).trim(),
        refreshToken: String(data.refresh_token).trim(),
        lastRefresh:
          savedRes.recordset[0]?.LastRefresh?.toISOString?.() ||
          new Date().toISOString(),
        expiresAt: savedRes.recordset[0]?.TokenExpiresAt?.toISOString?.() || null,
        oaMessage: oaCheck.success ? oaCheck.message : undefined,
      };
    }

    return { success: false, error: explainZaloOAuthError(data) };
  } catch (err: any) {
    console.error("Error exchanging Zalo authorization code:", err);
    return {
      success: false,
      error: "Lỗi kết nối tới máy chủ Zalo OAuth: " + err.message,
    };
  }
}

export async function refreshZaloToken() {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    const config = await getRawZaloConfigInternal();
    if (
      !config ||
      !config.AppID?.trim() ||
      !config.SecretKey?.trim() ||
      !config.RefreshToken?.trim()
    ) {
      return {
        success: false,
        error: "Thiếu App ID, Secret Key hoặc Refresh Token trong cấu hình Zalo OA.",
      };
    }

    try {
      const url = "https://oauth.zaloapp.com/v4/oa/access_token";
      const body = new URLSearchParams();
      body.append("app_id", String(config.AppID).trim());
      body.append("grant_type", "refresh_token");
      body.append("refresh_token", sanitizeAsciiToken(config.RefreshToken));

      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          secret_key: sanitizeAsciiToken(config.SecretKey),
        },
        body: body.toString(),
        cache: "no-store",
      });

      const data = await res.json();
      if (data.access_token && data.refresh_token) {
        const cleanAccess = sanitizeAsciiToken(data.access_token);
        const cleanRefresh = sanitizeAsciiToken(data.refresh_token);
        const expiresInSec = Math.max(
          3600,
          parseInt(String(data.expires_in || "90000"), 10) || 90000
        );
        const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
        const savedRes = await pool
          .request()
          .input("ID", sql.Int, config.ID)
          .input("AccessToken", sql.NVarChar(sql.MAX), cleanAccess)
          .input("RefreshToken", sql.NVarChar(sql.MAX), cleanRefresh)
          .input("ExpiresInSec", sql.Int, expiresInSec)
          .query(`
            UPDATE ZaloZNS_Config
            SET AccessToken = @AccessToken,
                RefreshToken = @RefreshToken,
                LastRefresh = GETDATE(),
                TokenExpiresAt = DATEADD(second, @ExpiresInSec, GETDATE())
            OUTPUT INSERTED.LastRefresh, INSERTED.TokenExpiresAt
            WHERE ID = @ID
          `);

        return {
          success: true,
          accessToken: cleanAccess,
          refreshToken: cleanRefresh,
          lastRefresh:
            savedRes.recordset[0]?.LastRefresh?.toISOString?.() ||
            new Date().toISOString(),
          expiresAt:
            savedRes.recordset[0]?.TokenExpiresAt?.toISOString?.() || undefined,
        };
      } else {
        return { success: false, error: explainZaloOAuthError(data) };
      }
    } catch (err: any) {
      console.error("Error refreshing Zalo token:", err);
      return { success: false, error: "Lỗi kết nối máy chủ Zalo: " + err.message };
    }
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export async function getValidZaloAccessToken(): Promise<{
  token: string | null;
  refreshed?: boolean;
  error?: string;
}> {
  const config = await getRawZaloConfigInternal();
  if (!config) {
    return { token: null, error: "Chưa có cấu hình Zalo OA trong cơ sở dữ liệu." };
  }

  const currentToken = sanitizeAsciiToken(config.AccessToken);
  const hasRefresh = Boolean(sanitizeAsciiToken(config.RefreshToken));
  const expiresAtMs = config.TokenExpiresAt
    ? new Date(config.TokenExpiresAt).getTime()
    : null;
  const isNearExpiry =
    expiresAtMs !== null && expiresAtMs - Date.now() < 15 * 60 * 1000;

  if ((!currentToken || isNearExpiry) && hasRefresh) {
    const refreshed = await refreshZaloToken();
    if (refreshed.success && refreshed.accessToken) {
      return { token: refreshed.accessToken, refreshed: true };
    }
    if (!currentToken) {
      return { token: null, error: refreshed.error };
    }
  }

  if (!currentToken) {
    return {
      token: null,
      error:
        "Hệ thống chưa có Access Token. Vui lòng cấp quyền Zalo OA (OAuth v4) tại trang Cấu hình API.",
    };
  }

  return { token: currentToken, refreshed: false };
}

export async function checkZaloConnection(providedToken?: string) {
  let token = sanitizeAsciiToken(providedToken);
  const usingDbToken = !token;

  if (!token) {
    const valid = await getValidZaloAccessToken();
    if (!valid.token) {
      return {
        success: false,
        error: valid.error || "Hệ thống chưa ghi nhận Access Token hợp lệ.",
      };
    }
    token = valid.token;
  }

  try {
    let res = await fetch("https://openapi.zalo.me/v2.0/oa/getoa", {
      method: "GET",
      headers: { access_token: token },
      cache: "no-store",
    });

    let data = await res.json();

    if (
      (data.error === -216 || data.error === -124) &&
      (usingDbToken || providedToken)
    ) {
      const refreshed = await refreshZaloToken();
      if (refreshed.success && refreshed.accessToken) {
        token = refreshed.accessToken;
        res = await fetch("https://openapi.zalo.me/v2.0/oa/getoa", {
          method: "GET",
          headers: { access_token: token },
          cache: "no-store",
        });
        data = await res.json();
        if (data.error === 0) {
          return {
            success: true,
            refreshedToken: MASKED_ZALO_SECRET,
            refreshedRefreshToken: MASKED_ZALO_SECRET,
            message: `Đã tự động làm mới Token & kết nối thành công! Tên OA: ${
              data.data?.name || "Không xác định"
            }, OA ID: ${data.data?.oa_id || "Không xác định"}`,
          };
        }
      } else if (data.error === -216) {
        return {
          success: false,
          error: `Access Token đã hết hạn 25 giờ (Mã -216) và không thể tự làm mới: ${refreshed.error}`,
        };
      }
    }

    if (data.error === 0) {
      return {
        success: true,
        message: `Kết nối thành công! Tên OA: ${
          data.data?.name || "Không xác định"
        }, OA ID: ${data.data?.oa_id || "Không xác định"}`,
      };
    } else {
      return {
        success: false,
        error: `Lỗi kết nối Zalo (Mã ${data.error}): ${data.message}`,
      };
    }
  } catch (err: any) {
    return {
      success: false,
      error: "Lỗi mạng hoặc hệ thống Zalo không phản hồi: " + err.message,
    };
  }
}

export async function checkZaloTemplate(templateId: string, providedToken?: string) {
  const cleanTpl = (templateId || "").trim();
  if (!cleanTpl) return { success: false, error: "Vui lòng nhập ID Mẫu." };

  let token = sanitizeAsciiToken(providedToken);
  if (!token) {
    const valid = await getValidZaloAccessToken();
    token = valid.token || "";
  }

  if (!token) {
    return { success: false, error: "Chưa có Access Token để kiểm tra." };
  }

  try {
    let res = await fetch(
      `https://business.openapi.zalo.me/template/info/v2?template_id=${encodeURIComponent(
        cleanTpl
      )}`,
      { method: "GET", headers: { access_token: token }, cache: "no-store" }
    );

    let data = await res.json();
    if (data.error === -216 || data.error === -124) {
      const refreshed = await refreshZaloToken();
      if (refreshed.success && refreshed.accessToken) {
        token = refreshed.accessToken;
        res = await fetch(
          `https://business.openapi.zalo.me/template/info/v2?template_id=${encodeURIComponent(
            cleanTpl
          )}`,
          { method: "GET", headers: { access_token: token }, cache: "no-store" }
        );
        data = await res.json();
      }
    }

    if (data.error === 0) {
      const paramNames = Array.isArray(data.data?.listParams)
        ? data.data.listParams.map((p: any) => p.name).join(", ")
        : "";
      return {
        success: true,
        message: `Mẫu hợp lệ! Tên mẫu: ${data.data?.templateName || "Không xác định"} (${
          data.data?.status || "ENABLE"
        })${paramNames ? ` — Biến: ${paramNames}` : ""}`,
      };
    } else {
      return {
        success: false,
        error: `Lỗi Zalo (Mã ${data.error}): ${data.message}`,
      };
    }
  } catch (err: any) {
    return {
      success: false,
      error: "Lỗi mạng hoặc hệ thống Zalo không phản hồi: " + err.message,
    };
  }
}

export async function getZaloHistory(type?: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);
    const request = pool.request();

    let query: string;
    if (type && type !== "ALL") {
      request.input("CampaignType", sql.NVarChar, type);
      query =
        "SELECT * FROM ZaloZNS_History WHERE CampaignType = @CampaignType ORDER BY ID DESC";
    } else {
      query = "SELECT * FROM ZaloZNS_History ORDER BY ID DESC";
    }

    const result = await request.query(query);
    return result.recordset;
  } catch (err) {
    console.error("Error fetching Zalo history:", err);
    return [];
  }
}

/**
 * Lưu và tải lại Lô danh sách học viên từ File Excel/CSV (giống danh_sach_nhap bản Python cũ)
 */
export async function saveZaloImportBatch(
  moduleType: string,
  batchLabel: string,
  rows: any[]
) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);
    const ins = await pool
      .request()
      .input("ModuleType", sql.NVarChar(50), moduleType)
      .input("BatchLabel", sql.NVarChar(255), batchLabel.slice(0, 250))
      .input("RowsJson", sql.NVarChar(sql.MAX), JSON.stringify(rows || []))
      .query(`
        INSERT INTO ZaloZNS_ImportBatches (ModuleType, BatchLabel, RowsJson)
        OUTPUT INSERTED.ID, INSERTED.BatchLabel, INSERTED.CreatedAt
        VALUES (@ModuleType, @BatchLabel, @RowsJson)
      `);
    return { success: true, batch: ins.recordset[0] };
  } catch (err: any) {
    console.error("Error saving Zalo import batch:", err);
    return { success: false, error: err.message };
  }
}

export async function getZaloImportBatches(moduleType?: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);
    const req = pool.request();
    let q = `
      SELECT TOP 40 ID, ModuleType, BatchLabel, CreatedAt
      FROM ZaloZNS_ImportBatches
    `;
    if (moduleType) {
      req.input("ModuleType", sql.NVarChar(50), moduleType);
      q += ` WHERE ModuleType = @ModuleType`;
    }
    q += ` ORDER BY ID DESC`;
    const res = await req.query(q);
    return res.recordset;
  } catch (err) {
    console.error("Error listing Zalo batches:", err);
    return [];
  }
}

export async function getZaloImportBatchRows(batchId: number) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);
    const res = await pool
      .request()
      .input("ID", sql.Int, batchId)
      .query(`SELECT TOP 1 RowsJson, BatchLabel FROM ZaloZNS_ImportBatches WHERE ID = @ID`);
    if (res.recordset.length === 0) return { success: false, rows: [] };
    const rows = JSON.parse(res.recordset[0].RowsJson || "[]");
    return { success: true, rows, label: res.recordset[0].BatchLabel };
  } catch (err: any) {
    return { success: false, rows: [], error: err.message };
  }
}

/**
 * Gửi 1 tin nhắn ZNS (tự động chuẩn hóa tham số mẫu + ghi lịch sử + tùy chọn xếp hàng đợi GĐ2)
 */
export async function sendZaloMessage(payload: {
  phone: string;
  template_id: string;
  template_data: Record<string, any>;
  campaignType: string;
  studentName: string;
  cccd: string;
  courseName: string;
  teacherName: string;
  scheduleStage2Date?: string;
  stage2TemplateId?: string;
  stage2TemplateData?: Record<string, any>;
  courseType?: string;
}) {
  const validToken = await getValidZaloAccessToken();
  if (!validToken.token) {
    return {
      success: false,
      error: validToken.error || "Hệ thống chưa ghi nhận Access Token hợp lệ.",
    };
  }

  let phone_number = (payload.phone || "").replace(/\D/g, "");
  if (phone_number.startsWith("0")) {
    phone_number = "84" + phone_number.substring(1);
  }

  const cleanTemplateId = (payload.template_id || "").trim();
  const sanitizedData = await buildSanitizedTemplateData(
    cleanTemplateId,
    payload.template_data || {}
  );

  const zaloPayload = {
    phone: phone_number,
    template_id: cleanTemplateId,
    template_data: sanitizedData,
  };

  try {
    let activeToken = validToken.token;
    let res = await fetch("https://business.openapi.zalo.me/message/template", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        access_token: activeToken,
      },
      body: JSON.stringify(zaloPayload),
    });

    let result = await res.json();

    if (result.error === -216 || result.error === -124) {
      const refreshed = await refreshZaloToken();
      if (refreshed.success && refreshed.accessToken) {
        activeToken = refreshed.accessToken;
        res = await fetch("https://business.openapi.zalo.me/message/template", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            access_token: activeToken,
          },
          body: JSON.stringify(zaloPayload),
        });
        result = await res.json();
      }
    }

    const isSuccess = result.error === 0;
    const msg = isSuccess
      ? "Thành công"
      : `Mã lỗi ${result.error}: ${result.message || "Không xác định"}`;

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    await pool
      .request()
      .input("CampaignType", sql.NVarChar(50), payload.campaignType)
      .input("StudentName", sql.NVarChar(255), payload.studentName || "")
      .input("CCCD", sql.NVarChar(50), payload.cccd || "")
      .input("Phone", sql.NVarChar(50), payload.phone || "")
      .input("CourseName", sql.NVarChar(255), payload.courseName || "")
      .input("Status", sql.NVarChar(50), isSuccess ? "Thành công" : "Thất bại")
      .input("ErrorDetail", sql.NVarChar(sql.MAX), msg)
      .input("TemplateID", sql.NVarChar(50), cleanTemplateId)
      .input("TeacherName", sql.NVarChar(255), payload.teacherName || "")
      .input("PayloadJson", sql.NVarChar(sql.MAX), JSON.stringify(zaloPayload))
      .query(`
        INSERT INTO ZaloZNS_History 
        (CampaignType, StudentName, CCCD, Phone, CourseName, SentTime, Status, ErrorDetail, TemplateID, TeacherName, PayloadJson)
        VALUES (@CampaignType, @StudentName, @CCCD, @Phone, @CourseName, GETDATE(), @Status, @ErrorDetail, @TemplateID, @TeacherName, @PayloadJson)
      `);

    // Nếu là Ô tô GĐ1 gửi thành công & có Ngày bắt đầu học phần 2 -> Xếp hàng đợi tự động GĐ2 (chống tạo trùng nếu HV đã có lịch Pending)
    if (isSuccess && payload.scheduleStage2Date) {
      const cfg = await getRawZaloConfigInternal();
      const s2Tpl = (
        payload.stage2TemplateId ||
        cfg?.TemplateID_Oto_Stage2 ||
        "591528"
      ).trim();
      const s2Data = payload.stage2TemplateData || sanitizedData;
      const schedDt = new Date(payload.scheduleStage2Date);

      const existQueueRes = await pool
        .request()
        .input("CCCD", sql.NVarChar(50), (payload.cccd || "").trim())
        .input("Phone", sql.NVarChar(50), (payload.phone || "").trim())
        .input("CourseName", sql.NVarChar(255), (payload.courseName || "").trim())
        .query(`
          SELECT TOP 1 ID
          FROM ZaloZNS_Queue
          WHERE CampaignType = 'OTO_GD2'
            AND Status = 'Pending'
            AND CourseName = @CourseName
            AND (
              (@CCCD <> '' AND CCCD = @CCCD)
              OR (@CCCD = '' AND @Phone <> '' AND Phone = @Phone)
            )
          ORDER BY ID DESC
        `);

      if (existQueueRes.recordset.length > 0) {
        await pool
          .request()
          .input("ID", sql.Int, existQueueRes.recordset[0].ID)
          .input("Phone", sql.NVarChar(50), payload.phone || "")
          .input("CourseType", sql.NVarChar(50), payload.courseType || "")
          .input("ScheduledTime", sql.DateTime, schedDt)
          .input("TemplateID", sql.NVarChar(50), s2Tpl)
          .input("TeacherName", sql.NVarChar(255), payload.teacherName || "")
          .input("PayloadJson", sql.NVarChar(sql.MAX), JSON.stringify(s2Data))
          .query(`
            UPDATE ZaloZNS_Queue
            SET Phone = @Phone,
                CourseType = @CourseType,
                ScheduledTime = @ScheduledTime,
                TemplateID = @TemplateID,
                TeacherName = @TeacherName,
                PayloadJson = @PayloadJson,
                ErrorDetail = NULL,
                UpdatedAt = GETDATE()
            WHERE ID = @ID
          `);
      } else {
        await pool
          .request()
          .input("StudentName", sql.NVarChar(255), payload.studentName || "")
          .input("CCCD", sql.NVarChar(50), payload.cccd || "")
          .input("Phone", sql.NVarChar(50), payload.phone || "")
          .input("CourseName", sql.NVarChar(255), payload.courseName || "")
          .input("CourseType", sql.NVarChar(50), payload.courseType || "")
          .input("Stage", sql.Int, 2)
          .input("ScheduledTime", sql.DateTime, schedDt)
          .input("TemplateID", sql.NVarChar(50), s2Tpl)
          .input("CampaignType", sql.NVarChar(50), "OTO_GD2")
          .input("TeacherName", sql.NVarChar(255), payload.teacherName || "")
          .input("PayloadJson", sql.NVarChar(sql.MAX), JSON.stringify(s2Data))
          .query(`
            INSERT INTO ZaloZNS_Queue 
            (StudentName, CCCD, Phone, CourseName, CourseType, Stage, ScheduledTime, Status, TemplateID, CampaignType, TeacherName, PayloadJson, CreatedAt, UpdatedAt)
            VALUES (@StudentName, @CCCD, @Phone, @CourseName, @CourseType, @Stage, @ScheduledTime, 'Pending', @TemplateID, @CampaignType, @TeacherName, @PayloadJson, GETDATE(), GETDATE())
          `);
      }
      revalidatePath("/zalo-oa/oto");
      revalidatePath("/zalo-oa/oto-queue");
    }

    return {
      success: isSuccess,
      message: msg,
      error: isSuccess ? undefined : msg,
    };
  } catch (err: any) {
    return { success: false, error: `Lỗi kết nối mạng: ${err.message}` };
  }
}

/**
 * Xếp lịch hẹn giờ hàng loạt vào ZaloZNS_Queue (dùng cho Nhắc lịch thi trước 1–3 ngày hoặc Thông báo trúng tuyển hẹn giờ)
 */
export async function enqueueZaloCampaignBatch(params: {
  campaignType: string;
  templateId: string;
  scheduledTimeIso: string; // e.g. '2026-11-28T08:00:00'
  items: Array<{
    studentName: string;
    cccd: string;
    phone: string;
    courseName: string;
    courseType: string;
    teacherName: string;
    templateData: Record<string, any>;
  }>;
}) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const cleanTpl = (params.templateId || "").trim();
    if (!cleanTpl) {
      return { success: false, error: "Chưa chọn Template ID Zalo ZNS." };
    }

    const schedDate = new Date(params.scheduledTimeIso);
    if (isNaN(schedDate.getTime())) {
      return { success: false, error: "Thời gian hẹn gửi không hợp lệ." };
    }

    let queued = 0;
    for (const item of params.items) {
      if (!item.phone || !item.phone.trim()) continue;
      const sanitized = await buildSanitizedTemplateData(cleanTpl, item.templateData);
      await pool
        .request()
        .input("StudentName", sql.NVarChar(255), item.studentName || "")
        .input("CCCD", sql.NVarChar(50), item.cccd || "")
        .input("Phone", sql.NVarChar(50), item.phone.trim())
        .input("CourseName", sql.NVarChar(255), item.courseName || "")
        .input("CourseType", sql.NVarChar(50), item.courseType || "")
        .input("Stage", sql.Int, 1)
        .input("ScheduledTime", sql.DateTime, schedDate)
        .input("TemplateID", sql.NVarChar(50), cleanTpl)
        .input("CampaignType", sql.NVarChar(50), params.campaignType)
        .input("TeacherName", sql.NVarChar(255), item.teacherName || "")
        .input("PayloadJson", sql.NVarChar(sql.MAX), JSON.stringify(sanitized))
        .query(`
          INSERT INTO ZaloZNS_Queue
          (StudentName, CCCD, Phone, CourseName, CourseType, Stage, ScheduledTime, Status, TemplateID, CampaignType, TeacherName, PayloadJson, CreatedAt, UpdatedAt)
          VALUES (@StudentName, @CCCD, @Phone, @CourseName, @CourseType, @Stage, @ScheduledTime, 'Pending', @TemplateID, @CampaignType, @TeacherName, @PayloadJson, GETDATE(), GETDATE())
        `);
      queued += 1;
    }

    revalidatePath("/zalo-oa/oto-queue");
    return { success: true, queuedCount: queued };
  } catch (err: any) {
    console.error("Error enqueueing Zalo campaign:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Gửi lại bản ghi từ bảng Lịch sử (hỗ trợ cả bản ghi cũ chưa có PayloadJson và cho phép sửa lại SĐT trước khi gửi)
 */
export async function resendFailedHistoryItem(
  historyId: number,
  overridePhone?: string
) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const rowRes = await pool
      .request()
      .input("ID", sql.Int, historyId)
      .query("SELECT TOP 1 * FROM ZaloZNS_History WHERE ID = @ID");

    if (rowRes.recordset.length === 0) {
      return { success: false, error: "Không tìm thấy bản ghi lịch sử." };
    }

    const h = rowRes.recordset[0];
    const targetPhone = String(overridePhone ?? h.Phone ?? "").trim();
    if (!targetPhone) {
      return { success: false, error: "Bản ghi thiếu Số điện thoại." };
    }

    const cfg = await getRawZaloConfigInternal();
    let tplId = String(h.TemplateID || "").trim();
    let tplData: Record<string, any> = {};

    if (h.PayloadJson) {
      try {
        const parsed = JSON.parse(h.PayloadJson);
        tplData = parsed.template_data || parsed || {};
        if (!tplId && parsed.template_id) {
          tplId = String(parsed.template_id).trim();
        }
      } catch {
        tplData = {};
      }
    }

    // Tự suy ra TemplateID nếu bản ghi cũ chưa lưu
    const cType = String(h.CampaignType || "OTO").toUpperCase();
    if (!tplId) {
      if (cType === "MOTO") tplId = cfg?.TemplateID_Moto || "591410";
      else if (cType === "OTO_GD2") tplId = cfg?.TemplateID_Oto_Stage2 || "591528";
      else if (cType === "HOC_SA_HINH") tplId = cfg?.TemplateID_SaHinh || "681215";
      else if (cType === "TUYEN_SINH") tplId = cfg?.TemplateID_Admission || "631653";
      else if (cType === "NHAC_THI_SH") tplId = cfg?.TemplateID_Exam_SH || "591410";
      else if (cType === "NHAC_THI_TN")
        tplId = cfg?.TemplateID_Exam_TN || "681200";
      else tplId = cfg?.TemplateID_Oto || "592002";
    }

    // Nếu bản ghi cũ chưa có PayloadJson, tự động khôi phục các biến từ thông tin khóa học & học viên
    if (Object.keys(tplData).length === 0) {
      let hang = cType === "MOTO" ? "A1" : "B-TD";
      let ngayBatDau = "";
      let ngayKetThuc = "";

      if (h.CourseName) {
        const cRes = await pool
          .request()
          .input("Course", sql.NVarChar(255), String(h.CourseName).trim())
          .query(`
            SELECT TOP 1
              a.Hang,
              ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), ''), a.NgayKhaiGiang) AS KhaiGiang,
              ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), ''), a.NgayBeGiang) AS BeGiang
            FROM App_Khoa a
            LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
            WHERE LTRIM(RTRIM(a.MaKhoa)) = @Course OR LTRIM(RTRIM(a.TenKhoa)) = @Course
          `);
        if (cRes.recordset[0]) {
          hang = cRes.recordset[0].Hang || hang;
          ngayBatDau = normalizeDateForZalo(cRes.recordset[0].KhaiGiang);
          ngayKetThuc = normalizeDateForZalo(cRes.recordset[0].BeGiang);
        }
      }

      const todayDmy = normalizeDateForZalo(
        new Date().toISOString().slice(0, 10)
      );
      tplData = {
        ten_hoc_vien: h.StudentName || "",
        ho_ten: h.StudentName || "",
        cccd: h.CCCD || "",
        ma_ho_so: h.CCCD || h.CourseName || "HS",
        ten_khoa_hoc: h.CourseName || "",
        khoa_hoc: h.CourseName || "",
        hang,
        hang_gplx: hang,
        hang_dao_tao: hang,
        ngay_bat_dau: ngayBatDau || todayDmy,
        ngay_khai_giang: ngayBatDau || todayDmy,
        ngay_ket_thuc: ngayKetThuc || todayDmy,
        ngay_be_giang: ngayKetThuc || todayDmy,
        ngay_thi_sat_hach: ngayKetThuc || todayDmy,
      };
    }

    const res = await sendZaloMessage({
      phone: targetPhone,
      template_id: tplId,
      template_data: tplData,
      campaignType: h.CampaignType || "OTO",
      studentName: h.StudentName || "",
      cccd: h.CCCD || "",
      courseName: h.CourseName || "",
      teacherName: h.TeacherName || "",
    });

    revalidatePath("/zalo-oa/history");
    return res;
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteZaloHistoryItem(historyId: number) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("ID", sql.Int, historyId)
      .query("DELETE FROM ZaloZNS_History WHERE ID = @ID");
    revalidatePath("/zalo-oa/history");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function getStudentsForZalo(courseId: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");

    const courseResult = await pool
      .request()
      .input("MaKhoa", sql.NVarChar, courseId)
      .query(`
        SELECT 
          a.MaKhoa,
          ISNULL(a.TenKhoa, a.MaKhoa) as TenKhoa,
          a.Hang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), ''), a.NgayKhaiGiang) as KhaiGiang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), ''), a.NgayBeGiang) as BeGiang,
          ISNULL(k.LtKT, '') as LtKT,
          ISNULL(a.NgayTotNghiep, '') as NgayTotNghiep,
          ISNULL(a.NgaySatHach, '') as NgaySatHach
        FROM App_Khoa a
        LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
        WHERE LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);

    if (courseResult.recordset.length === 0) return null;
    const course = courseResult.recordset[0];

    const studentsResult = await pool
      .request()
      .input("MaKhoa", sql.NVarChar, courseId)
      .query(`
        SELECT h.MaDK, h.HoTen, h.NgaySinh, h.CCCD, h.SDT, h.GiaoVien
        FROM App_HocVien_V2 h
        WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        ORDER BY h.NgayNhap ASC, h.MaDK ASC
      `);

    return {
      course: {
        id: course.MaKhoa,
        name: course.TenKhoa || course.MaKhoa,
        hang: course.Hang || "",
        khaiGiang: course.KhaiGiang || "",
        beGiang: course.BeGiang || "",
        ltKt: course.LtKT || "",
        totNghiep: course.NgayTotNghiep || "",
        satHach: course.NgaySatHach || "",
      },
      students: studentsResult.recordset.map((s, idx) => ({
        stt: idx + 1,
        maHoSo: s.MaDK || "",
        name: s.HoTen || "",
        dob: s.NgaySinh || "",
        cccd: s.CCCD || "",
        sdt: s.SDT || "",
        gv: s.GiaoVien || "",
      })),
    };
  } catch (err) {
    console.error("Error fetching students for Zalo:", err);
    return null;
  }
}

/**
 * Lấy danh sách Kỳ thi (TN / SH) và thí sinh đối chiếu SĐT từ App_HocVien_V2 (hỗ trợ tùy chọn lấy từ DB bên cạnh tải File Excel)
 */
export async function getExamSchedulesForZalo() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    const res = await pool.request().query(`
      SELECT id, type, exam_date, title, location, student_count
      FROM exam_schedules
      WHERE type IN ('SH', 'TN')
      ORDER BY exam_date DESC, id DESC
    `);
    return res.recordset;
  } catch (err) {
    console.error("Error fetching exam schedules for Zalo:", err);
    return [];
  }
}

export async function getExamCandidatesWithPhoneForZalo(scheduleId: number) {
  try {
    const poolSh = await getDbConnection("DP_SH_System");
    const defaultDb = process.env.SQL_DATABASE || "dp_system";

    const schRes = await poolSh
      .request()
      .input("ID", sql.Int, scheduleId)
      .query("SELECT TOP 1 * FROM exam_schedules WHERE id = @ID");

    if (schRes.recordset.length === 0) return null;
    const sch = schRes.recordset[0];
    const isTn = sch.type === "TN";

    const query = isTn
      ? `
        SELECT 
          g.stt, g.sbd, g.name, g.dob, g.cccd, g.hang, g.exam_date,
          ISNULL(h.SDT, '') as sdt,
          ISNULL(h.GiaoVien, '') as gv,
          ISNULL(a.TenKhoa, ISNULL(h.MaKhoa, '')) as khoa,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), ''), ISNULL(a.NgayKhaiGiang, '')) as khaiGiang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), ''), ISNULL(a.NgayBeGiang, '')) as beGiang,
          ISNULL(a.NgayTotNghiep, '') as ngayCapGxn
        FROM DP_SH_System.dbo.graduation_students g
        OUTER APPLY (
          SELECT TOP 1 SDT, GiaoVien, MaKhoa
          FROM ${defaultDb}.dbo.App_HocVien_V2 hv
          WHERE LTRIM(RTRIM(hv.CCCD)) = LTRIM(RTRIM(g.cccd))
          ORDER BY hv.NgayNhap DESC
        ) h
        LEFT JOIN ${defaultDb}.dbo.App_Khoa a ON LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        LEFT JOIN ${defaultDb}.dbo.App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
        WHERE g.exam_date = @ExamDate
        ORDER BY TRY_CAST(g.stt AS INT) ASC
      `
      : `
        SELECT 
          s.stt, s.sbd, s.name, s.dob, s.cccd, s.hang, s.exam_date, s.ndsh,
          ISNULL(s.gv, ISNULL(h.GiaoVien, '')) as gv,
          ISNULL(h.SDT, '') as sdt,
          ISNULL(a.TenKhoa, ISNULL(h.MaKhoa, '')) as khoa,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), ''), ISNULL(a.NgayKhaiGiang, '')) as khaiGiang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), ''), ISNULL(a.NgayBeGiang, '')) as beGiang,
          ISNULL(a.NgayTotNghiep, '') as ngayCapGxn
        FROM DP_SH_System.dbo.students s
        OUTER APPLY (
          SELECT TOP 1 SDT, GiaoVien, MaKhoa
          FROM ${defaultDb}.dbo.App_HocVien_V2 hv
          WHERE LTRIM(RTRIM(hv.CCCD)) = LTRIM(RTRIM(s.cccd))
          ORDER BY hv.NgayNhap DESC
        ) h
        LEFT JOIN ${defaultDb}.dbo.App_Khoa a ON LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        LEFT JOIN ${defaultDb}.dbo.App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
        WHERE s.exam_date = @ExamDate
        ORDER BY TRY_CAST(s.stt AS INT) ASC
      `;

    const stdRes = await poolSh
      .request()
      .input("ExamDate", sql.NVarChar, sch.exam_date)
      .query(query);

    return {
      schedule: sch,
      students: stdRes.recordset,
    };
  } catch (err) {
    console.error("Error getting exam candidates for Zalo:", err);
    return null;
  }
}

export async function getZaloQueue(campaignFilter?: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);
    const req = pool.request();

    const conditions: string[] = ["ISNULL(q.Status, 'Pending') <> 'Skipped'"];
    if (campaignFilter && campaignFilter !== "ALL") {
      req.input("CampaignFilter", sql.NVarChar(50), campaignFilter);
      conditions.push("ISNULL(q.CampaignType, N'OTO_GD2') = @CampaignFilter");
    }
    const whereClause = `WHERE ${conditions.join(" AND ")}`;

    const result = await req.query(`
      SELECT
        q.*,
        gd1.SentTime AS Gd1SentTime,
        gd1.Status AS Gd1Status,
        gd1.TemplateID AS Gd1TemplateID
      FROM ZaloZNS_Queue q
      OUTER APPLY (
        SELECT TOP 1 h.SentTime, h.Status, h.TemplateID
        FROM ZaloZNS_History h
        WHERE h.CampaignType = N'OTO'
          AND h.Status = N'Thành công'
          AND (
            (ISNULL(LTRIM(RTRIM(q.CCCD)), N'') <> N'' AND LTRIM(RTRIM(h.CCCD)) = LTRIM(RTRIM(q.CCCD)))
            OR (ISNULL(LTRIM(RTRIM(q.Phone)), N'') <> N'' AND LTRIM(RTRIM(h.Phone)) = LTRIM(RTRIM(q.Phone)))
          )
          AND (
            ISNULL(LTRIM(RTRIM(q.CourseName)), N'') = N''
            OR LTRIM(RTRIM(h.CourseName)) = LTRIM(RTRIM(q.CourseName))
          )
        ORDER BY h.SentTime DESC, h.ID DESC
      ) gd1
      ${whereClause}
      ORDER BY
        CASE WHEN q.Status = 'Pending' THEN 0 WHEN q.Status = 'Failed' THEN 1 ELSE 2 END ASC,
        q.ScheduledTime ASC,
        q.ID DESC
    `);
    return result.recordset;
  } catch (err) {
    console.error("Error fetching Zalo Queue:", err);
    return [];
  }
}

/**
 * Đối chiếu trạng thái đã gửi GĐ1 & hàng chờ GĐ2 cho danh sách học viên Ô tô
 * để hiển thị ngay trên trang Học Online Ô tô (biết ai đã gửi GĐ1, ai đang chờ GĐ2, ai đã xong GĐ2)
 */
export async function getOtoStageTrackingForCourse(courseLabelOrId?: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const [histRes, queueRes] = await Promise.all([
      pool.request().query(`
        SELECT ID, CampaignType, StudentName, CCCD, Phone, CourseName, SentTime, Status, ErrorDetail
        FROM ZaloZNS_History
        WHERE CampaignType IN (N'OTO', N'OTO_GD2')
        ORDER BY ID ASC
      `),
      pool.request().query(`
        SELECT ID, StudentName, CCCD, Phone, CourseName, ScheduledTime, Status, ErrorDetail, PayloadJson
        FROM ZaloZNS_Queue
        WHERE ISNULL(CampaignType, N'OTO_GD2') = N'OTO_GD2'
        ORDER BY ID ASC
      `),
    ]);

    const normCourse = (s: any) => String(s || "").trim().toLowerCase();
    const targetCourse = normCourse(courseLabelOrId);

    const matchesCourse = (rowCourse: any) => {
      if (!targetCourse) return true;
      const rc = normCourse(rowCourse);
      if (!rc) return false;
      return (
        rc === targetCourse ||
        rc.includes(targetCourse) ||
        targetCourse.includes(rc)
      );
    };

    const byKey: Record<
      string,
      {
        gd1Sent: boolean;
        gd1SentAt?: string;
        gd1FailedError?: string;
        gd2QueueId?: number;
        gd2Status?: "Pending" | "Sent" | "Failed";
        gd2ScheduledAt?: string;
        gd2SentAt?: string;
        gd2Error?: string;
      }
    > = {};

    const getKeys = (cccdRaw: any, phoneRaw: any) => {
      const keys: string[] = [];
      const c = String(cccdRaw || "").trim();
      const p = String(phoneRaw || "").replace(/\D/g, "");
      const normP = p.startsWith("84") ? "0" + p.slice(2) : p;
      if (c) keys.push(`cccd:${c}`);
      if (normP) keys.push(`phone:${normP}`);
      return keys;
    };

    for (const h of histRes.recordset) {
      if (!matchesCourse(h.CourseName)) continue;
      const keys = getKeys(h.CCCD, h.Phone);
      for (const k of keys) {
        const cur = byKey[k] || { gd1Sent: false };
        if (h.CampaignType === "OTO") {
          if (h.Status === "Thành công") {
            cur.gd1Sent = true;
            cur.gd1SentAt = h.SentTime
              ? new Date(h.SentTime).toISOString()
              : undefined;
            cur.gd1FailedError = undefined;
          } else if (!cur.gd1Sent) {
            cur.gd1FailedError = h.ErrorDetail || "Lỗi gửi GĐ1";
          }
        } else if (h.CampaignType === "OTO_GD2") {
          if (h.Status === "Thành công") {
            cur.gd2Status = "Sent";
            cur.gd2SentAt = h.SentTime
              ? new Date(h.SentTime).toISOString()
              : undefined;
          }
        }
        byKey[k] = cur;
      }
    }

    for (const q of queueRes.recordset) {
      if (!matchesCourse(q.CourseName)) continue;
      const keys = getKeys(q.CCCD, q.Phone);
      const stRaw = String(q.Status || "").trim().toLowerCase();
      const qStatus: "Pending" | "Sent" | "Failed" =
        stRaw === "sent" || stRaw === "đã gửi"
          ? "Sent"
          : stRaw === "failed" || stRaw === "thất bại"
          ? "Failed"
          : "Pending";

      for (const k of keys) {
        const cur = byKey[k] || { gd1Sent: false };
        cur.gd2QueueId = Number(q.ID);
        if (cur.gd2Status !== "Sent" || qStatus === "Pending") {
          cur.gd2Status = qStatus;
        }
        cur.gd2ScheduledAt = q.ScheduledTime
          ? new Date(q.ScheduledTime).toISOString()
          : undefined;
        if (qStatus === "Failed" && q.ErrorDetail) {
          cur.gd2Error = q.ErrorDetail;
        }
        byKey[k] = cur;
      }
    }

    return byKey;
  } catch (err) {
    console.error("Error getting OTO stage tracking:", err);
    return {};
  }
}

/**
 * Đổi giờ hẹn gửi GĐ2 hàng loạt cho toàn bộ học viên đang chờ (Pending) của một khóa học
 */
export async function bulkUpdateOtoStage2Schedule(params: {
  courseName: string;
  scheduledTimeIso: string;
  ngayBatDauDmy?: string;
}) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const schedDt = new Date(params.scheduledTimeIso);
    if (isNaN(schedDt.getTime())) {
      return { success: false, error: "Thời gian hẹn mới không hợp lệ." };
    }

    const req = pool
      .request()
      .input("ScheduledTime", sql.DateTime, schedDt);

    let whereSql = `WHERE ISNULL(CampaignType, N'OTO_GD2') = N'OTO_GD2' AND Status = 'Pending'`;
    if (params.courseName && params.courseName !== "ALL") {
      req.input("CourseName", sql.NVarChar(255), params.courseName.trim());
      whereSql += ` AND CourseName = @CourseName`;
    }

    const rowsRes = await req.query(`
      SELECT ID, PayloadJson FROM ZaloZNS_Queue ${whereSql}
    `);

    let updated = 0;
    for (const r of rowsRes.recordset) {
      let payloadObj: Record<string, any> = {};
      if (r.PayloadJson) {
        try {
          payloadObj = JSON.parse(r.PayloadJson);
        } catch {
          payloadObj = {};
        }
      }
      if (params.ngayBatDauDmy) {
        payloadObj.ngay_bat_dau = params.ngayBatDauDmy;
      }
      await pool
        .request()
        .input("ID", sql.Int, r.ID)
        .input("ScheduledTime", sql.DateTime, schedDt)
        .input("PayloadJson", sql.NVarChar(sql.MAX), JSON.stringify(payloadObj))
        .query(`
          UPDATE ZaloZNS_Queue
          SET ScheduledTime = @ScheduledTime,
              PayloadJson = @PayloadJson,
              UpdatedAt = GETDATE()
          WHERE ID = @ID
        `);
      updated += 1;
    }

    revalidatePath("/zalo-oa/oto");
    revalidatePath("/zalo-oa/oto-queue");
    return { success: true, updatedCount: updated };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteZaloQueueItem(id: number) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("ID", sql.Int, id)
      .query("DELETE FROM ZaloZNS_Queue WHERE ID = @ID");
    revalidatePath("/zalo-oa/oto-queue");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function updateZaloQueueTime(id: number, scheduledTime: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("ID", sql.Int, id)
      .input("ScheduledTime", sql.DateTime, new Date(scheduledTime))
      .query(
        "UPDATE ZaloZNS_Queue SET ScheduledTime = @ScheduledTime, UpdatedAt = GETDATE() WHERE ID = @ID"
      );
    revalidatePath("/zalo-oa/oto-queue");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Cập nhật đầy đủ thông tin học viên & thời gian hẹn gửi trong Hàng đợi (giống Sửa Thông Tin GĐ2 ở bản Python cũ)
 */
export async function updateZaloQueueDetails(data: {
  id: number;
  studentName: string;
  cccd: string;
  phone: string;
  courseType: string;
  courseName: string;
  scheduledTime: string;
  ngayBatDau?: string;
  ngayKetThuc?: string;
  resetToPending?: boolean;
}) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const cur = await pool
      .request()
      .input("ID", sql.Int, data.id)
      .query("SELECT TOP 1 PayloadJson, Status FROM ZaloZNS_Queue WHERE ID = @ID");

    let payloadObj: Record<string, any> = {};
    if (cur.recordset[0]?.PayloadJson) {
      try {
        payloadObj = JSON.parse(cur.recordset[0].PayloadJson);
      } catch {
        payloadObj = {};
      }
    }

    payloadObj.ten_hoc_vien = data.studentName.trim();
    payloadObj.cccd = data.cccd.trim();
    payloadObj.hang = data.courseType.trim();
    payloadObj.ten_khoa_hoc = data.courseName.trim();
    if (data.ngayBatDau) payloadObj.ngay_bat_dau = data.ngayBatDau.trim();
    if (data.ngayKetThuc) payloadObj.ngay_ket_thuc = data.ngayKetThuc.trim();

    const nextStatus =
      data.resetToPending || cur.recordset[0]?.Status !== "Sent"
        ? "Pending"
        : cur.recordset[0]?.Status || "Pending";

    await pool
      .request()
      .input("ID", sql.Int, data.id)
      .input("StudentName", sql.NVarChar(255), data.studentName.trim())
      .input("CCCD", sql.NVarChar(50), data.cccd.trim())
      .input("Phone", sql.NVarChar(50), data.phone.trim())
      .input("CourseType", sql.NVarChar(50), data.courseType.trim())
      .input("CourseName", sql.NVarChar(255), data.courseName.trim())
      .input("ScheduledTime", sql.DateTime, new Date(data.scheduledTime))
      .input("PayloadJson", sql.NVarChar(sql.MAX), JSON.stringify(payloadObj))
      .input("Status", sql.NVarChar(50), nextStatus)
      .query(`
        UPDATE ZaloZNS_Queue
        SET StudentName = @StudentName,
            CCCD = @CCCD,
            Phone = @Phone,
            CourseType = @CourseType,
            CourseName = @CourseName,
            ScheduledTime = @ScheduledTime,
            PayloadJson = @PayloadJson,
            Status = @Status,
            ErrorDetail = CASE WHEN @Status = 'Pending' THEN NULL ELSE ErrorDetail END,
            UpdatedAt = GETDATE()
        WHERE ID = @ID
      `);

    revalidatePath("/zalo-oa/oto-queue");
    return { success: true, status: nextStatus };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Bắn ngay lập tức 1 dòng trong Hàng đợi mà không cần chờ tới giờ hẹn
 */
export async function sendZaloQueueItemNow(queueId: number) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const rowRes = await pool
      .request()
      .input("ID", sql.Int, queueId)
      .query("SELECT TOP 1 * FROM ZaloZNS_Queue WHERE ID = @ID");

    if (rowRes.recordset.length === 0) {
      return { success: false, error: "Không tìm thấy lịch hẹn này." };
    }

    const q = rowRes.recordset[0];
    if (!q.Phone || !String(q.Phone).trim()) {
      return { success: false, error: "Học viên này thiếu Số điện thoại." };
    }

    const cfg = await getRawZaloConfigInternal();
    const tplId = String(
      q.TemplateID || cfg?.TemplateID_Oto_Stage2 || "591528"
    ).trim();

    let rawData: Record<string, any> = {};
    if (q.PayloadJson) {
      try {
        rawData = JSON.parse(q.PayloadJson);
      } catch {
        rawData = {};
      }
    }

    if (Object.keys(rawData).length === 0) {
      const schedDmy = q.ScheduledTime
        ? normalizeDateForZalo(new Date(q.ScheduledTime).toISOString().slice(0, 10))
        : normalizeDateForZalo(new Date().toISOString().slice(0, 10));
      rawData = {
        ten_hoc_vien: q.StudentName || "",
        cccd: q.CCCD || "",
        hang: q.CourseType || "B-TD",
        ten_khoa_hoc: q.CourseName || "",
        ngay_bat_dau: schedDmy,
        ngay_ket_thuc: schedDmy,
      };
    }

    const res = await sendZaloMessage({
      phone: q.Phone,
      template_id: tplId,
      template_data: rawData,
      campaignType: q.CampaignType || "OTO_GD2",
      studentName: q.StudentName || "",
      cccd: q.CCCD || "",
      courseName: q.CourseName || "",
      teacherName: q.TeacherName || "Hệ thống tự động",
      courseType: q.CourseType || "",
    });

    await pool
      .request()
      .input("ID", sql.Int, queueId)
      .input("Status", sql.NVarChar(50), res.success ? "Sent" : "Failed")
      .input(
        "ErrorDetail",
        sql.NVarChar(sql.MAX),
        res.success ? null : res.error || res.message || "Lỗi gửi ZNS"
      )
      .query(`
        UPDATE ZaloZNS_Queue
        SET Status = @Status,
            ErrorDetail = @ErrorDetail,
            UpdatedAt = GETDATE()
        WHERE ID = @ID
      `);

    revalidatePath("/zalo-oa/oto-queue");
    revalidatePath("/zalo-oa/history");
    return res;
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

const CAMPAIGN_TO_STAGE: Record<string, JourneyStageNumber> = {
  TUYEN_SINH: 1,
  OTO: 2,
  OTO_GD2: 3,
  HOC_SA_HINH: 4,
  NHAC_THI_TN: 5,
  NHAC_THI_SH: 6,
};

function normMatchCccd(raw?: string | null): string {
  return String(raw || "").replace(/\D/g, "").trim();
}

function normMatchPhone(raw?: string | null): string {
  let d = String(raw || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("84") && d.length >= 11) d = "0" + d.slice(2);
  else if (!d.startsWith("0") && d.length === 9) d = "0" + d;
  return d;
}

function detectIsMotoCourse(hang?: string | null, maKhoa?: string | null, tenKhoa?: string | null): boolean {
  const h = String(hang || "").trim().toUpperCase();
  if (h === "A1" || h === "A" || h.startsWith("A1") || h === "MOTO" || h === "MÔ TÔ") {
    return true;
  }
  const combined = `${tenKhoa || ""} ${maKhoa || ""}`.toUpperCase();
  if (!h && (combined.includes("A1") || /\bMOTO\b/.test(combined))) return true;
  return false;
}

/**
 * Lấy danh sách khóa học kèm Tiến độ đào tạo + trạng thái In BC1 / In Thẻ + Lộ trình ZNS đã lưu
 */
export async function getCoursesForZaloJourney(): Promise<CourseScheduleMeta[]> {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const hasChecklistRes = await pool.request().query(`
      SELECT CASE WHEN OBJECT_ID('dbo.App_Course_Records_Checklist', 'U') IS NOT NULL THEN 1 ELSE 0 END AS HasTbl
    `);
    const hasChecklist = Number(hasChecklistRes.recordset[0]?.HasTbl || 0) === 1;

    const result = await pool.request().query(`
      SELECT
        LTRIM(RTRIM(k.MaKhoa)) AS MaKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), LTRIM(RTRIM(k.MaKhoa))) AS TenKhoa,
        ISNULL(LTRIM(RTRIM(k.Hang)), N'') AS Hang,
        ISNULL(NULLIF(LTRIM(RTRIM(k.TrungTam)), N''), N'Đại Phát') AS TrungTam,
        ISNULL(NULLIF(LTRIM(RTRIM(k.TinhTrang)), N''), N'Đang đào tạo') AS TinhTrang,
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayHoc)), N''), ISNULL(LTRIM(RTRIM(k.NgayKhaiGiang)), N'')) AS KhaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(LTRIM(RTRIM(k.NgayBeGiang)), N'')) AS BeGiang,
        ISNULL(LTRIM(RTRIM(d.LtBD)), N'') AS LtBD,
        ISNULL(LTRIM(RTRIM(d.LtKT)), N'') AS LtKT,
        ISNULL(LTRIM(RTRIM(d.ShBD)), N'') AS ShBD,
        ISNULL(LTRIM(RTRIM(d.ShKT)), N'') AS ShKT,
        ISNULL(LTRIM(RTRIM(d.DatBD)), N'') AS DatBD,
        ISNULL(LTRIM(RTRIM(d.DatKT)), N'') AS DatKT,
        ISNULL(LTRIM(RTRIM(k.NgayTotNghiep)), N'') AS TotNghiep,
        ISNULL(LTRIM(RTRIM(k.NgaySatHach)), N'') AS SatHach,
        ISNULL(hv.cnt, 0) AS StudentCount,
        ${
          hasChecklist
            ? "ISNULL(ck.HasBC1, 0) AS HasBC1, ISNULL(ck.TheDaoTaoVerified, 0) AS TheDaoTaoVerified,"
            : "CAST(0 AS BIT) AS HasBC1, CAST(0 AS BIT) AS TheDaoTaoVerified,"
        }
        CASE WHEN j.ID IS NOT NULL THEN 1 ELSE 0 END AS HasSavedJourney
      FROM dbo.App_Khoa k
      LEFT JOIN dbo.App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
      OUTER APPLY (
        SELECT COUNT(*) AS cnt
        FROM dbo.App_HocVien_V2 hv
        WHERE LTRIM(RTRIM(hv.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
      ) hv
      ${
        hasChecklist
          ? "LEFT JOIN dbo.App_Course_Records_Checklist ck ON LTRIM(RTRIM(ck.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))"
          : ""
      }
      LEFT JOIN dbo.ZaloZNS_CourseJourney j ON LTRIM(RTRIM(j.CourseKey)) = LTRIM(RTRIM(k.MaKhoa))
      WHERE k.MaKhoa IS NOT NULL
        AND LTRIM(RTRIM(k.MaKhoa)) <> N''
        AND LTRIM(RTRIM(k.MaKhoa)) <> N'HANG_CHO'
      ORDER BY k.Id DESC
    `);

    return result.recordset.map((r: any) => ({
      id: String(r.MaKhoa || "").trim(),
      name: String(r.TenKhoa || r.MaKhoa || "").trim(),
      hang: String(r.Hang || "").trim(),
      trungTam: String(r.TrungTam || "Đại Phát").trim(),
      tinhTrang: String(r.TinhTrang || "").trim(),
      isMoto: detectIsMotoCourse(r.Hang, r.MaKhoa, r.TenKhoa),
      studentCount: Number(r.StudentCount || 0),
      khaiGiang: String(r.KhaiGiang || "").trim(),
      beGiang: String(r.BeGiang || "").trim(),
      ltBd: String(r.LtBD || "").trim(),
      ltKt: String(r.LtKT || "").trim(),
      shBd: String(r.ShBD || "").trim(),
      shKt: String(r.ShKT || "").trim(),
      datBd: String(r.DatBD || "").trim(),
      datKt: String(r.DatKT || "").trim(),
      totNghiep: String(r.TotNghiep || "").trim(),
      satHach: String(r.SatHach || "").trim(),
      hasBC1: Boolean(r.HasBC1),
      theDaoTaoVerified: Boolean(r.TheDaoTaoVerified),
      hasSavedJourney: Boolean(r.HasSavedJourney),
    }));
  } catch (err) {
    console.error("Error fetching courses for Zalo journey:", err);
    return [];
  }
}

/**
 * Tải chi tiết Lộ trình 6 Giai đoạn của 1 khóa + ghép ma trận trạng thái từng học viên từ History & Queue
 */
export async function getCourseZaloJourneyData(courseId: string): Promise<{
  course: CourseScheduleMeta | null;
  savedStages: JourneyStageConfig[] | null;
  presetType: "OTO_FULL" | "MOTO_BASIC" | null;
  manualBC1Verified: boolean;
  manualCardsVerified: boolean;
  students: JourneyStudentRow[];
}> {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const courses = await getCoursesForZaloJourney();
    const cleanId = (courseId || "").trim();
    const course = courses.find((c) => c.id === cleanId) || null;
    const courseName = course?.name || cleanId;

    const [savedRes, studentsRes, historyRes, queueRes] = await Promise.all([
      pool
        .request()
        .input("CourseKey", sql.NVarChar(100), cleanId)
        .query("SELECT TOP 1 * FROM dbo.ZaloZNS_CourseJourney WHERE CourseKey = @CourseKey"),
      pool
        .request()
        .input("MaKhoa", sql.NVarChar(100), cleanId)
        .query(`
          SELECT h.MaDK, h.HoTen, h.NgaySinh, h.CCCD, h.SDT, h.GiaoVien
          FROM dbo.App_HocVien_V2 h
          WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
          ORDER BY h.NgayNhap ASC, h.MaDK ASC
        `),
      pool
        .request()
        .input("CourseKey", sql.NVarChar(255), cleanId)
        .input("CourseName", sql.NVarChar(255), courseName)
        .query(`
          SELECT ID, CampaignType, StudentName, CCCD, Phone, Status, ErrorDetail, SentTime
          FROM dbo.ZaloZNS_History
          WHERE LTRIM(RTRIM(CourseName)) IN (@CourseKey, @CourseName)
          ORDER BY SentTime DESC, ID DESC
        `),
      pool
        .request()
        .input("CourseKey", sql.NVarChar(255), cleanId)
        .input("CourseName", sql.NVarChar(255), courseName)
        .query(`
          SELECT ID, CampaignType, Stage, StudentName, CCCD, Phone, Status, ErrorDetail, ScheduledTime, UpdatedAt
          FROM dbo.ZaloZNS_Queue
          WHERE JourneyKey = @CourseKey OR LTRIM(RTRIM(CourseName)) IN (@CourseKey, @CourseName)
          ORDER BY UpdatedAt DESC, ID DESC
        `),
    ]);

    const savedRow = savedRes.recordset[0] || null;
    let savedStages: JourneyStageConfig[] | null = null;
    if (savedRow?.StagesConfigJson) {
      try {
        savedStages = JSON.parse(savedRow.StagesConfigJson);
      } catch {
        savedStages = null;
      }
    }

    const byKeyStage = new Map<string, JourneyCellState>();
    const setIfHigher = (
      cccdRaw: string,
      phoneRaw: string,
      stage: JourneyStageNumber,
      incoming: JourneyCellState
    ) => {
      const rank = { NONE: 0, SKIPPED: 1, FAILED: 2, PENDING: 3, SENT: 4 };
      const keys = [
        cccdRaw ? `C:${cccdRaw}:${stage}` : "",
        phoneRaw ? `P:${phoneRaw}:${stage}` : "",
      ].filter(Boolean);
      for (const k of keys) {
        const cur = byKeyStage.get(k);
        if (!cur || rank[incoming.status] > rank[cur.status]) {
          byKeyStage.set(k, incoming);
        }
      }
    };

    for (const h of historyRes.recordset) {
      const stg = CAMPAIGN_TO_STAGE[String(h.CampaignType || "").toUpperCase()];
      if (!stg) continue;
      const cccd = normMatchCccd(h.CCCD);
      const phone = normMatchPhone(h.Phone);
      const isOk = String(h.Status || "").trim() === "Thành công";
      setIfHigher(cccd, phone, stg, {
        status: isOk ? "SENT" : "FAILED",
        historyId: Number(h.ID),
        sentTime: h.SentTime ? new Date(h.SentTime).toISOString() : undefined,
        errorDetail: isOk ? undefined : String(h.ErrorDetail || ""),
      });
    }

    for (const q of queueRes.recordset) {
      const stg =
        CAMPAIGN_TO_STAGE[String(q.CampaignType || "").toUpperCase()] ||
        (Number(q.Stage) >= 1 && Number(q.Stage) <= 6
          ? (Number(q.Stage) as JourneyStageNumber)
          : undefined);
      if (!stg) continue;
      const cccd = normMatchCccd(q.CCCD);
      const phone = normMatchPhone(q.Phone);
      const qSt = String(q.Status || "Pending").trim().toLowerCase();
      let mapped: JourneyCellState["status"] = "PENDING";
      if (qSt === "sent") mapped = "SENT";
      else if (qSt === "failed") mapped = "FAILED";
      else if (qSt === "skipped") mapped = "SKIPPED";

      setIfHigher(cccd, phone, stg, {
        status: mapped,
        queueId: Number(q.ID),
        scheduledTime: q.ScheduledTime
          ? new Date(q.ScheduledTime).toISOString()
          : undefined,
        errorDetail: q.ErrorDetail ? String(q.ErrorDetail) : undefined,
      });
    }

    const students: JourneyStudentRow[] = studentsRes.recordset.map((s: any, idx: number) => {
      const cccd = String(s.CCCD || "").trim();
      const phone = normMatchPhone(s.SDT);
      const normC = normMatchCccd(cccd);
      const stages = createEmptyStagesRecord();
      ([1, 2, 3, 4, 5, 6] as JourneyStageNumber[]).forEach((num) => {
        const hit =
          (normC && byKeyStage.get(`C:${normC}:${num}`)) ||
          (phone && byKeyStage.get(`P:${phone}:${num}`));
        if (hit) stages[num] = hit;
      });

      return {
        rowKey: `j-${cleanId}-${idx}-${cccd || s.HoTen}`,
        stt: idx + 1,
        maHoSo: s.MaDK || "",
        name: s.HoTen || "",
        dob: normalizeDateForZalo(s.NgaySinh),
        cccd,
        sdt: phone || String(s.SDT || "").trim(),
        gv: s.GiaoVien || "",
        khoa: courseName,
        hang: course?.hang || "",
        khaiGiang: normalizeDateForZalo(course?.khaiGiang),
        beGiang: normalizeDateForZalo(course?.beGiang),
        ngayCapGxn: normalizeDateForZalo(course?.totNghiep),
        stages,
      };
    });

    return {
      course,
      savedStages,
      presetType: (savedRow?.PresetType as any) || null,
      manualBC1Verified: Boolean(savedRow?.ManualBC1Verified),
      manualCardsVerified: Boolean(savedRow?.ManualCardsVerified),
      students,
    };
  } catch (err) {
    console.error("Error loading course Zalo journey:", err);
    return {
      course: null,
      savedStages: null,
      presetType: null,
      manualBC1Verified: false,
      manualCardsVerified: false,
      students: [],
    };
  }
}

export async function saveCourseZaloJourneyConfig(params: {
  courseKey: string;
  courseName: string;
  hang: string;
  presetType: "OTO_FULL" | "MOTO_BASIC";
  stages: JourneyStageConfig[];
  manualBC1Verified: boolean;
  manualCardsVerified: boolean;
}) {
  try {
    const session = await getSession();
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const req = pool
      .request()
      .input("CourseKey", sql.NVarChar(100), params.courseKey.trim())
      .input("CourseName", sql.NVarChar(255), params.courseName.trim())
      .input("Hang", sql.NVarChar(50), params.hang.trim())
      .input("PresetType", sql.NVarChar(30), params.presetType)
      .input("StagesConfigJson", sql.NVarChar(sql.MAX), JSON.stringify(params.stages))
      .input("ManualBC1Verified", sql.Bit, params.manualBC1Verified ? 1 : 0)
      .input("ManualCardsVerified", sql.Bit, params.manualCardsVerified ? 1 : 0)
      .input("UpdatedBy", sql.NVarChar(150), session?.fullName || session?.username || "User");

    await req.query(`
      IF EXISTS (SELECT 1 FROM dbo.ZaloZNS_CourseJourney WHERE CourseKey = @CourseKey)
        UPDATE dbo.ZaloZNS_CourseJourney
        SET CourseName = @CourseName,
            Hang = @Hang,
            PresetType = @PresetType,
            StagesConfigJson = @StagesConfigJson,
            ManualBC1Verified = @ManualBC1Verified,
            ManualCardsVerified = @ManualCardsVerified,
            UpdatedBy = @UpdatedBy,
            UpdatedAt = GETDATE()
        WHERE CourseKey = @CourseKey
      ELSE
        INSERT INTO dbo.ZaloZNS_CourseJourney
          (CourseKey, CourseName, Hang, PresetType, StagesConfigJson, ManualBC1Verified, ManualCardsVerified, UpdatedBy, UpdatedAt)
        VALUES
          (@CourseKey, @CourseName, @Hang, @PresetType, @StagesConfigJson, @ManualBC1Verified, @ManualCardsVerified, @UpdatedBy, GETDATE())
    `);

    revalidatePath("/zalo-oa/journey");
    return { success: true };
  } catch (err: any) {
    console.error("Error saving course Zalo journey config:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Xếp hàng đợi chống gửi trùng cho 1 giai đoạn trong Lộ trình ZNS
 */
export async function enqueueZaloJourneyStageBatch(params: {
  journeyKey: string;
  stage: JourneyStageNumber;
  campaignType: JourneyCampaignType;
  templateId: string;
  scheduledTimeIso: string;
  items: Array<{
    studentName: string;
    cccd: string;
    phone: string;
    courseName: string;
    courseType: string;
    teacherName: string;
    templateData: Record<string, any>;
  }>;
}) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const cleanTpl = (params.templateId || "").trim();
    if (!cleanTpl) {
      return { success: false, error: "Chưa có Template ID cho giai đoạn này." };
    }

    const schedDate = new Date(params.scheduledTimeIso);
    if (isNaN(schedDate.getTime())) {
      return { success: false, error: "Thời gian hẹn gửi không hợp lệ." };
    }

    const courseKey = params.journeyKey.trim();
    const courseNames = Array.from(
      new Set([courseKey, ...params.items.map((i) => i.courseName.trim()).filter(Boolean)])
    );

    const [sentHistRes, existingQueueRes] = await Promise.all([
      pool
        .request()
        .input("CampaignType", sql.NVarChar(50), params.campaignType)
        .input("NamesJson", sql.NVarChar(sql.MAX), JSON.stringify(courseNames))
        .query(`
          SELECT CCCD, Phone
          FROM dbo.ZaloZNS_History
          WHERE CampaignType = @CampaignType
            AND Status = N'Thành công'
            AND LTRIM(RTRIM(CourseName)) IN (SELECT [value] FROM OPENJSON(@NamesJson))
        `),
      pool
        .request()
        .input("JourneyKey", sql.NVarChar(100), courseKey)
        .input("CampaignType", sql.NVarChar(50), params.campaignType)
        .input("NamesJson", sql.NVarChar(sql.MAX), JSON.stringify(courseNames))
        .query(`
          SELECT ID, CCCD, Phone, Status
          FROM dbo.ZaloZNS_Queue
          WHERE CampaignType = @CampaignType
            AND (
              JourneyKey = @JourneyKey
              OR LTRIM(RTRIM(CourseName)) IN (SELECT [value] FROM OPENJSON(@NamesJson))
            )
          ORDER BY ID DESC
        `),
    ]);

    const sentCccds = new Set<string>();
    const sentPhones = new Set<string>();
    for (const r of sentHistRes.recordset) {
      const c = normMatchCccd(r.CCCD);
      const p = normMatchPhone(r.Phone);
      if (c) sentCccds.add(c);
      if (p) sentPhones.add(p);
    }

    const queueByCccd = new Map<string, { ID: number; Status: string }>();
    const queueByPhone = new Map<string, { ID: number; Status: string }>();
    for (const q of existingQueueRes.recordset) {
      const c = normMatchCccd(q.CCCD);
      const p = normMatchPhone(q.Phone);
      const entry = { ID: Number(q.ID), Status: String(q.Status || "Pending") };
      if (c && !queueByCccd.has(c)) queueByCccd.set(c, entry);
      if (p && !queueByPhone.has(p)) queueByPhone.set(p, entry);
    }

    let queued = 0;
    let updated = 0;
    let skippedSent = 0;
    let skippedDisabled = 0;

    for (const item of params.items) {
      const cleanPhone = normMatchPhone(item.phone);
      const cleanCccd = normMatchCccd(item.cccd);
      if (!cleanPhone) continue;

      if ((cleanCccd && sentCccds.has(cleanCccd)) || sentPhones.has(cleanPhone)) {
        skippedSent += 1;
        continue;
      }

      const existing =
        (cleanCccd && queueByCccd.get(cleanCccd)) || queueByPhone.get(cleanPhone);

      if (existing && existing.Status.toLowerCase() === "skipped") {
        skippedDisabled += 1;
        continue;
      }

      const sanitized = await buildSanitizedTemplateData(cleanTpl, item.templateData);

      if (existing) {
        await pool
          .request()
          .input("ID", sql.Int, existing.ID)
          .input("Phone", sql.NVarChar(50), cleanPhone)
          .input("CourseName", sql.NVarChar(255), item.courseName || courseKey)
          .input("CourseType", sql.NVarChar(50), item.courseType || "")
          .input("Stage", sql.Int, params.stage)
          .input("ScheduledTime", sql.DateTime, schedDate)
          .input("TemplateID", sql.NVarChar(50), cleanTpl)
          .input("JourneyKey", sql.NVarChar(100), courseKey)
          .input("TeacherName", sql.NVarChar(255), item.teacherName || "")
          .input("PayloadJson", sql.NVarChar(sql.MAX), JSON.stringify(sanitized))
          .query(`
            UPDATE dbo.ZaloZNS_Queue
            SET Phone = @Phone,
                CourseName = @CourseName,
                CourseType = @CourseType,
                Stage = @Stage,
                ScheduledTime = @ScheduledTime,
                Status = 'Pending',
                TemplateID = @TemplateID,
                JourneyKey = @JourneyKey,
                TeacherName = @TeacherName,
                PayloadJson = @PayloadJson,
                ErrorDetail = NULL,
                UpdatedAt = GETDATE()
            WHERE ID = @ID
          `);
        updated += 1;
      } else {
        await pool
          .request()
          .input("StudentName", sql.NVarChar(255), item.studentName || "")
          .input("CCCD", sql.NVarChar(50), item.cccd || "")
          .input("Phone", sql.NVarChar(50), cleanPhone)
          .input("CourseName", sql.NVarChar(255), item.courseName || courseKey)
          .input("CourseType", sql.NVarChar(50), item.courseType || "")
          .input("Stage", sql.Int, params.stage)
          .input("ScheduledTime", sql.DateTime, schedDate)
          .input("TemplateID", sql.NVarChar(50), cleanTpl)
          .input("CampaignType", sql.NVarChar(50), params.campaignType)
          .input("JourneyKey", sql.NVarChar(100), courseKey)
          .input("TeacherName", sql.NVarChar(255), item.teacherName || "")
          .input("PayloadJson", sql.NVarChar(sql.MAX), JSON.stringify(sanitized))
          .query(`
            INSERT INTO dbo.ZaloZNS_Queue
            (StudentName, CCCD, Phone, CourseName, CourseType, Stage, ScheduledTime, Status, TemplateID, CampaignType, JourneyKey, TeacherName, PayloadJson, CreatedAt, UpdatedAt)
            VALUES (@StudentName, @CCCD, @Phone, @CourseName, @CourseType, @Stage, @ScheduledTime, 'Pending', @TemplateID, @CampaignType, @JourneyKey, @TeacherName, @PayloadJson, GETDATE(), GETDATE())
          `);
        queued += 1;
      }
    }

    revalidatePath("/zalo-oa/journey");
    revalidatePath("/zalo-oa/oto-queue");
    return { success: true, queuedCount: queued, updatedCount: updated, skippedSent, skippedDisabled };
  } catch (err: any) {
    console.error("Error enqueueing Zalo journey stage:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Dời lịch + cập nhật biến ngày trong PayloadJson cho toàn bộ tin đang chờ (Pending) của 1 giai đoạn thuộc khóa
 */
export async function rescheduleZaloJourneyStage(params: {
  journeyKey: string;
  courseName: string;
  campaignType: JourneyCampaignType;
  templateId: string;
  newScheduledTimeIso: string;
  overridePayloadFields: Record<string, any>;
}) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const schedDate = new Date(params.newScheduledTimeIso);
    if (isNaN(schedDate.getTime())) {
      return { success: false, error: "Thời gian dời lịch không hợp lệ." };
    }

    const pendingRes = await pool
      .request()
      .input("JourneyKey", sql.NVarChar(100), params.journeyKey.trim())
      .input("CourseName", sql.NVarChar(255), params.courseName.trim())
      .input("CampaignType", sql.NVarChar(50), params.campaignType)
      .query(`
        SELECT ID, PayloadJson, TemplateID
        FROM dbo.ZaloZNS_Queue
        WHERE Status = 'Pending'
          AND CampaignType = @CampaignType
          AND (JourneyKey = @JourneyKey OR LTRIM(RTRIM(CourseName)) IN (@JourneyKey, @CourseName))
      `);

    const rows = pendingRes.recordset;
    if (rows.length === 0) {
      return { success: true, updatedCount: 0 };
    }

    for (const r of rows) {
      let existingPayload: Record<string, any> = {};
      if (r.PayloadJson) {
        try {
          existingPayload = JSON.parse(r.PayloadJson);
        } catch {
          existingPayload = {};
        }
      }
      const merged = { ...existingPayload, ...params.overridePayloadFields };
      const tplId = (params.templateId || r.TemplateID || "").trim();
      const sanitized = tplId ? await buildSanitizedTemplateData(tplId, merged) : merged;

      await pool
        .request()
        .input("ID", sql.Int, r.ID)
        .input("ScheduledTime", sql.DateTime, schedDate)
        .input("TemplateID", sql.NVarChar(50), tplId)
        .input("PayloadJson", sql.NVarChar(sql.MAX), JSON.stringify(sanitized))
        .query(`
          UPDATE dbo.ZaloZNS_Queue
          SET ScheduledTime = @ScheduledTime,
              TemplateID = @TemplateID,
              PayloadJson = @PayloadJson,
              UpdatedAt = GETDATE()
          WHERE ID = @ID
        `);
    }

    revalidatePath("/zalo-oa/journey");
    revalidatePath("/zalo-oa/oto-queue");
    return { success: true, updatedCount: rows.length };
  } catch (err: any) {
    console.error("Error rescheduling journey stage:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Đánh dấu Bỏ qua (hoặc Hủy bỏ qua) cho 1 hoặc nhiều học viên ở 1 giai đoạn (dùng khi lọc danh sách thi hoặc HV bảo lưu)
 */
export async function setZaloJourneyStageSkipStatus(params: {
  journeyKey: string;
  courseName: string;
  stage: JourneyStageNumber;
  campaignType: JourneyCampaignType;
  skip: boolean;
  reason?: string;
  students: Array<{
    studentName: string;
    cccd: string;
    phone: string;
    courseType: string;
    teacherName: string;
  }>;
}) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloSchema(pool);

    const courseKey = params.journeyKey.trim();
    const courseName = params.courseName.trim() || courseKey;

    let affected = 0;
    for (const st of params.students) {
      const cleanCccd = normMatchCccd(st.cccd);
      const cleanPhone = normMatchPhone(st.phone);

      const existRes = await pool
        .request()
        .input("JourneyKey", sql.NVarChar(100), courseKey)
        .input("CourseName", sql.NVarChar(255), courseName)
        .input("CampaignType", sql.NVarChar(50), params.campaignType)
        .input("CCCD", sql.NVarChar(50), cleanCccd)
        .input("Phone", sql.NVarChar(50), cleanPhone)
        .query(`
          SELECT TOP 1 ID, Status
          FROM dbo.ZaloZNS_Queue
          WHERE CampaignType = @CampaignType
            AND (JourneyKey = @JourneyKey OR LTRIM(RTRIM(CourseName)) IN (@JourneyKey, @CourseName))
            AND (
              (@CCCD <> '' AND REPLACE(ISNULL(CCCD, ''), ' ', '') = @CCCD)
              OR (@Phone <> '' AND REPLACE(ISNULL(Phone, ''), ' ', '') = @Phone)
            )
          ORDER BY ID DESC
        `);

      const existing = existRes.recordset[0];
      if (params.skip) {
        const msg = (params.reason || "Bỏ qua thủ công / Không thuộc DS duyệt").slice(0, 300);
        if (existing) {
          await pool
            .request()
            .input("ID", sql.Int, existing.ID)
            .input("ErrorDetail", sql.NVarChar(sql.MAX), msg)
            .query(`
              UPDATE dbo.ZaloZNS_Queue
              SET Status = 'Skipped', ErrorDetail = @ErrorDetail, UpdatedAt = GETDATE()
              WHERE ID = @ID
            `);
        } else {
          await pool
            .request()
            .input("StudentName", sql.NVarChar(255), st.studentName || "")
            .input("CCCD", sql.NVarChar(50), st.cccd || "")
            .input("Phone", sql.NVarChar(50), cleanPhone || st.phone || "")
            .input("CourseName", sql.NVarChar(255), courseName)
            .input("CourseType", sql.NVarChar(50), st.courseType || "")
            .input("Stage", sql.Int, params.stage)
            .input("CampaignType", sql.NVarChar(50), params.campaignType)
            .input("JourneyKey", sql.NVarChar(100), courseKey)
            .input("TeacherName", sql.NVarChar(255), st.teacherName || "")
            .input("ErrorDetail", sql.NVarChar(sql.MAX), msg)
            .query(`
              INSERT INTO dbo.ZaloZNS_Queue
              (StudentName, CCCD, Phone, CourseName, CourseType, Stage, ScheduledTime, Status, TemplateID, CampaignType, JourneyKey, TeacherName, PayloadJson, ErrorDetail, CreatedAt, UpdatedAt)
              VALUES (@StudentName, @CCCD, @Phone, @CourseName, @CourseType, @Stage, GETDATE(), 'Skipped', N'', @CampaignType, @JourneyKey, @TeacherName, N'{}', @ErrorDetail, GETDATE(), GETDATE())
            `);
        }
        affected += 1;
      } else if (existing && String(existing.Status || "").toLowerCase() === "skipped") {
        await pool
          .request()
          .input("ID", sql.Int, existing.ID)
          .query("DELETE FROM dbo.ZaloZNS_Queue WHERE ID = @ID");
        affected += 1;
      }
    }

    revalidatePath("/zalo-oa/journey");
    revalidatePath("/zalo-oa/oto-queue");
    return { success: true, affected };
  } catch (err: any) {
    console.error("Error updating journey stage skip status:", err);
    return { success: false, error: err.message };
  }
}

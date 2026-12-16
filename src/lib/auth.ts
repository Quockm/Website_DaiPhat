import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { isRoleAllowedForModule, normalizeRole } from "@/lib/permissions";

function getJwtKey(): Uint8Array {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (!envSecret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("CRITICAL: Biến môi trường JWT_SECRET chưa được cấu hình trên máy chủ!");
    }
    return new TextEncoder().encode("dev-only-ephemeral-secret-configure-jwt-secret-in-env");
  }
  return new TextEncoder().encode(envSecret);
}

export interface SessionPayload {
  id: number;
  username: string;
  fullName: string;
  role: string;
  boPhan?: string;
  deviceHash?: string;
}

export async function encrypt(payload: SessionPayload) {
  return await new SignJWT({ ...payload, role: normalizeRole(payload.role) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getJwtKey());
}

export async function decrypt(input: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(input, getJwtKey(), {
      algorithms: ["HS256"],
    });
    const parsed = payload as unknown as SessionPayload;
    if (!parsed || !parsed.id || !parsed.username || !parsed.role) {
      return null;
    }
    return {
      ...parsed,
      role: normalizeRole(parsed.role),
    };
  } catch {
    return null;
  }
}

export async function login(user: SessionPayload) {
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const session = await encrypt({
    ...user,
    role: normalizeRole(user.role),
  });

  const cookieStore = await cookies();
  const { shouldUseSecureCookie } = await import("@/lib/device-identity");
  const { headers } = await import("next/headers");
  const h = await headers().catch(() => null);
  cookieStore.set("session", session, {
    expires,
    httpOnly: true,
    secure: shouldUseSecureCookie(h),
    sameSite: "lax",
    path: "/",
  });
}

export async function logout() {
  const cookieStore = await cookies();
  const { shouldUseSecureCookie } = await import("@/lib/device-identity");
  const { headers } = await import("next/headers");
  const h = await headers().catch(() => null);
  cookieStore.set("session", "", {
    expires: new Date(0),
    httpOnly: true,
    secure: shouldUseSecureCookie(h),
    sameSite: "lax",
    path: "/",
  });
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const session = cookieStore.get("session")?.value;
  if (!session) return null;
  return await decrypt(session);
}

// Bộ nhớ đệm trạng thái tài khoản 30 giây để phát hiện tài khoản bị khóa hoặc đổi quyền tức thì
const liveUserStatusCache = new Map<
  number,
  { checkedAt: number; isActive: boolean; role: string; boPhan?: string }
>();

export function invalidateUserSessionCache(userId?: number) {
  if (typeof userId === "number") {
    liveUserStatusCache.delete(userId);
  } else {
    liveUserStatusCache.clear();
  }
}

/**
 * Bắt buộc người gọi Server Action / API phải đăng nhập và tài khoản còn đang hoạt động (IsActive = 1)
 */
export async function requireAuth(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) {
    throw new Error("Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.");
  }

  const now = Date.now();
  const cached = liveUserStatusCache.get(session.id);
  if (cached && now - cached.checkedAt < 30_000) {
    if (!cached.isActive) {
      throw new Error("Tài khoản của bạn đã bị khóa.");
    }
    const cachedRole = normalizeRole(cached.role);
    const cookieStore = await cookies();
    const { DEVICE_COOKIE_NAME, verifySignedDeviceToken, computeDeviceTokenHash } =
      await import("@/lib/device-identity");
    const { isAdminSessionDeviceTrusted, isSessionDeviceStillTrusted } = await import(
      "@/lib/login-device-guard"
    );
    const rawDevCookie = cookieStore.get(DEVICE_COOKIE_NAME)?.value;
    const verifiedRaw = verifySignedDeviceToken(rawDevCookie);
    const browserHash = verifiedRaw
      ? computeDeviceTokenHash(verifiedRaw)
      : null;

    if (cachedRole === "Admin") {
      const okAdminDevice = await isAdminSessionDeviceTrusted(
        session.id,
        browserHash,
        session.deviceHash
      );
      if (!okAdminDevice) {
        throw new Error(
          "Thiết bị này không phải máy Admin được cấp phép. Vui lòng đăng nhập từ máy quản trị."
        );
      }
    } else {
      const okDevice = await isSessionDeviceStillTrusted(
        session.id,
        browserHash,
        session.deviceHash
      );
      if (!okDevice) {
        throw new Error(
          "Thiết bị này đã bị thu hồi quyền truy cập hoặc chưa xác thực OTP."
        );
      }
    }
    return {
      ...session,
      role: cachedRole,
      ...(cached.boPhan ? { boPhan: cached.boPhan } : {}),
    };
  }

  try {
    const { getDbConnection } = await import("@/lib/db");
    const sql = (await import("mssql")).default;
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const res = await pool
      .request()
      .input("ID", sql.Int, session.id)
      .query("SELECT Role, BoPhanNhap, IsActive FROM App_Users WHERE ID = @ID");

    const row = res.recordset[0];
    if (!row || !row.IsActive) {
      liveUserStatusCache.set(session.id, {
        checkedAt: now,
        isActive: false,
        role: session.role,
      });
      throw new Error("Tài khoản không tồn tại hoặc đã bị khóa.");
    }

    const liveRole = normalizeRole(row.Role);

    const cookieStore = await cookies();
    const { DEVICE_COOKIE_NAME, verifySignedDeviceToken, computeDeviceTokenHash } =
      await import("@/lib/device-identity");
    const { isAdminSessionDeviceTrusted, isSessionDeviceStillTrusted } = await import(
      "@/lib/login-device-guard"
    );
    const rawDevCookie = cookieStore.get(DEVICE_COOKIE_NAME)?.value;
    const verifiedRaw = verifySignedDeviceToken(rawDevCookie);
    const browserHash = verifiedRaw
      ? computeDeviceTokenHash(verifiedRaw)
      : null;

    if (liveRole === "Admin") {
      const okAdminDevice = await isAdminSessionDeviceTrusted(
        session.id,
        browserHash,
        session.deviceHash
      );
      if (!okAdminDevice) {
        throw new Error(
          "Thiết bị này không phải máy Admin được cấp phép. Vui lòng đăng nhập từ máy quản trị."
        );
      }
    } else {
      const stillTrusted = await isSessionDeviceStillTrusted(
        session.id,
        browserHash,
        session.deviceHash
      );
      if (!stillTrusted) {
        throw new Error(
          "Thiết bị này đã bị thu hồi quyền truy cập hoặc chưa xác thực OTP."
        );
      }
    }

    liveUserStatusCache.set(session.id, {
      checkedAt: now,
      isActive: true,
      role: liveRole,
      boPhan: row.BoPhanNhap || session.boPhan,
    });

    return {
      ...session,
      role: liveRole,
      ...(row.BoPhanNhap ? { boPhan: row.BoPhanNhap } : {}),
    };
  } catch (err: any) {
    if (
      err?.message?.includes("khóa") ||
      err?.message?.includes("không tồn tại") ||
      err?.message?.includes("thu hồi") ||
      err?.message?.includes("OTP") ||
      err?.message?.includes("Admin") ||
      err?.message?.includes("cấp phép")
    ) {
      throw err;
    }
    // Nếu DB tạm bận trong 1 nhịp, vẫn trả về phiên JWT đã ký hợp lệ
    return session;
  }
}

/**
 * Bắt buộc người gọi phải thuộc một trong các nhóm quyền được phép (Admin luôn được phép)
 */
export async function requireRoles(allowedRoles: string[]): Promise<SessionPayload> {
  const session = await requireAuth();
  if (session.role === "Admin") {
    return session;
  }
  const normalizedAllowed = allowedRoles.map((r) => normalizeRole(r));
  if (!normalizedAllowed.includes(normalizeRole(session.role))) {
    throw new Error("Tài khoản của bạn không được phân quyền thực hiện thao tác này.");
  }
  return session;
}

/**
 * Kiểm tra quyền động theo Ma trận Phân quyền (RBAC) đã lưu trong CSDL
 */
export async function requireModulePermission(
  moduleIds: string | string[]
): Promise<SessionPayload> {
  const session = await requireAuth();
  if (session.role === "Admin") {
    return session;
  }
  const { getLiveRbacMatrix } = await import("@/lib/rbac-server");
  const matrix = await getLiveRbacMatrix();
  const list = Array.isArray(moduleIds) ? moduleIds : [moduleIds];
  const ok = list.some((mid) => isRoleAllowedForModule(session.role, mid, matrix));
  if (!ok) {
    throw new Error("Tài khoản của bạn không được phân quyền truy cập chức năng này.");
  }
  return session;
}

export async function updateSession(
  request: NextRequest
): Promise<{ response: NextResponse; user: SessionPayload } | null> {
  const session = request.cookies.get("session")?.value;
  if (!session) return null;

  const parsed = await decrypt(session);
  if (!parsed) return null;

  const isServerActionOrRsc =
    request.method !== "GET" ||
    request.headers.has("next-action") ||
    request.headers.has("rsc") ||
    request.headers.has("next-router-prefetch") ||
    request.headers.get("purpose") === "prefetch";

  if (isServerActionOrRsc) {
    return { response: NextResponse.next(), user: parsed };
  }

  const expSec = (parsed as unknown as { exp?: number }).exp;
  if (typeof expSec === "number") {
    const remainingMs = expSec * 1000 - Date.now();
    if (remainingMs > 12 * 60 * 60 * 1000) {
      return { response: NextResponse.next(), user: parsed };
    }
  }

  const cleanPayload: SessionPayload = {
    id: parsed.id,
    username: parsed.username,
    fullName: parsed.fullName,
    role: normalizeRole(parsed.role),
    ...(parsed.boPhan ? { boPhan: parsed.boPhan } : {}),
    ...(parsed.deviceHash ? { deviceHash: parsed.deviceHash } : {}),
  };

  const { shouldUseSecureCookie } = await import("@/lib/device-identity");
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const res = NextResponse.next();
  res.cookies.set({
    name: "session",
    value: await encrypt(cleanPayload),
    httpOnly: true,
    expires,
    secure: shouldUseSecureCookie(request.headers),
    sameSite: "lax",
    path: "/",
  });
  return { response: res, user: cleanPayload };
}

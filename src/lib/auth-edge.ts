import { jwtVerify, SignJWT } from "jose";
import { NextRequest, NextResponse } from "next/server";
import { normalizeRole } from "@/lib/permissions";
import type { SessionPayload } from "@/lib/auth";

function shouldUseSecureCookieEdge(request: NextRequest): boolean {
  const explicit = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (explicit === "true" || explicit === "1") return true;
  if (explicit === "false" || explicit === "0") return false;
  if (process.env.NODE_ENV !== "production") return false;
  const proto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (proto === "https") return true;
  if (proto === "http") return false;
  return request.nextUrl.protocol === "https:";
}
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

async function encryptEdge(payload: SessionPayload) {
  return await new SignJWT({ ...payload, role: normalizeRole(payload.role) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getJwtKey());
}

async function decryptEdge(input: string): Promise<SessionPayload | null> {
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

export async function updateSessionEdge(
  request: NextRequest
): Promise<{ response: NextResponse; user: SessionPayload } | null> {
  const session = request.cookies.get("session")?.value;
  if (!session) return null;

  const parsed = await decryptEdge(session);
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

  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const res = NextResponse.next();
  res.cookies.set({
    name: "session",
    value: await encryptEdge(cleanPayload),
    httpOnly: true,
    expires,
    secure: shouldUseSecureCookieEdge(request),
    sameSite: "lax",
    path: "/",
  });
  return { response: res, user: cleanPayload };
}

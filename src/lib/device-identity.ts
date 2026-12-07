import crypto from "crypto";
import os from "os";
import { execFile } from "child_process";
import { cookies, headers } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

export const DEVICE_COOKIE_NAME = "nas_dev_id";
const DEVICE_COOKIE_MAX_AGE_MS = 730 * 24 * 60 * 60 * 1000; // 2 năm trên đúng trình duyệt / máy tính

export interface BrowserDeviceIdentity {
  rawToken: string;
  isNewCookie: boolean;
  tokenHash: string;
  deviceCode: string; // Dạng MAC-ID 6 cụm hex: VD "DE-8A-4F-19-C2-0B"
  clientIp: string;
  lanMac: string | null;
  userAgentSummary: string;
}

export function getDeviceHmacSecret(): string {
  return (
    process.env.JWT_SECRET?.trim() ||
    "daiphat-nas-device-binding-secret-2026"
  );
}

export function signDeviceUuid(uuid: string): string {
  const sig = crypto
    .createHmac("sha256", getDeviceHmacSecret())
    .update(`nas-dev:${uuid}`)
    .digest("hex")
    .slice(0, 32);
  return `${uuid}.${sig}`;
}

export function verifySignedDeviceToken(rawCookie?: string | null): string | null {
  if (!rawCookie || !rawCookie.includes(".")) return null;
  const [uuid, sig] = rawCookie.split(".");
  if (!uuid || !sig || uuid.length < 16) return null;
  const expected = crypto
    .createHmac("sha256", getDeviceHmacSecret())
    .update(`nas-dev:${uuid}`)
    .digest("hex")
    .slice(0, 32);
  if (sig.length !== expected.length) return null;
  try {
    const ok = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    return ok ? rawCookie : null;
  } catch {
    return null;
  }
}

export function computeDeviceTokenHash(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function formatHexAsMacId(hexStr: string): string {
  const clean = hexStr
    .replace(/[^0-9a-fA-F]/g, "")
    .toUpperCase()
    .padEnd(12, "0")
    .slice(0, 12);
  return clean.match(/.{1,2}/g)?.join("-") || clean;
}

export function extractIpFromHeaders(h: { get(name: string): string | null }): string {
  const normalizeIp = (raw: string) => {
    const cleaned = raw.trim().replace(/^::ffff:/i, "");
    return cleaned === "::1" ? "127.0.0.1" : cleaned;
  };

  const cfIp = h.get("cf-connecting-ip")?.trim();
  if (cfIp) return normalizeIp(cfIp);

  const realIp = h.get("x-real-ip")?.trim();
  if (realIp) return normalizeIp(realIp);

  const xff = h.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return normalizeIp(first);
  }

  return "127.0.0.1";
}

export function shouldUseSecureCookie(h?: { get(name: string): string | null } | null): boolean {
  const explicit = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (explicit === "true" || explicit === "1") return true;
  if (explicit === "false" || explicit === "0") return false;

  if (process.env.NODE_ENV !== "production") return false;
  if (h) {
    const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    if (proto === "https") return true;
    if (proto === "http") return false;
    const referer = h.get("referer") || h.get("origin") || "";
    if (referer.startsWith("http://")) return false;
    if (referer.startsWith("https://")) return true;
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().toLowerCase() || "";
  if (appUrl.startsWith("http://")) return false;
  return true;
}

export function summarizeUserAgent(uaRaw?: string | null): string {
  const ua = String(uaRaw || "");
  if (!ua) return "Trình duyệt không xác định";

  let osName = "Thiết bị khác";
  if (/Windows NT 10\.0/i.test(ua)) osName = "Windows 10/11";
  else if (/Windows NT/i.test(ua)) osName = "Windows";
  else if (/Mac OS X/i.test(ua)) osName = "macOS";
  else if (/Android/i.test(ua)) osName = "Android";
  else if (/iPhone|iPad/i.test(ua)) osName = "iOS";
  else if (/Linux/i.test(ua)) osName = "Linux";

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
  else if (/CocCocBrowser\//i.test(ua)) browser = "Cốc Cốc";
  else if (/Chrome\//i.test(ua)) browser = "Google Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

  return `${osName} • ${browser}`;
}

const arpCache = new Map<string, { mac: string | null; expiresAt: number }>();

function isPrivateLanIp(ip: string): boolean {
  return (
    ip.startsWith("192.168.") ||
    ip.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
  );
}

function getLocalMachinePhysicalMac(): string | null {
  try {
    const nets = os.networkInterfaces();
    for (const items of Object.values(nets)) {
      if (!items) continue;
      for (const iface of items) {
        if (!iface.internal && iface.mac && iface.mac !== "00:00:00:00:00:00") {
          return iface.mac.replace(/:/g, "-").toUpperCase();
        }
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

export async function tryLookupLanArpMac(ip: string): Promise<string | null> {
  if (ip === "127.0.0.1") {
    return getLocalMachinePhysicalMac();
  }
  if (!isPrivateLanIp(ip)) return null;
  const cached = arpCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.mac;
  }

  const mac = await new Promise<string | null>((resolve) => {
    execFile("arp", ["-a"], { timeout: 600 }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const lines = stdout.split(/\r?\n/);
      for (const line of lines) {
        if (!line.includes(ip)) continue;
        const m = line.match(/([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}/);
        if (m?.[0]) {
          const normalized = m[0].replace(/:/g, "-").toUpperCase();
          if (normalized !== "FF-FF-FF-FF-FF-FF") {
            return resolve(normalized);
          }
        }
      }
      resolve(null);
    });
  });

  arpCache.set(ip, { mac, expiresAt: Date.now() + 5 * 60_000 });
  return mac;
}

/**
 * Dùng cho API Route nhận NextRequest
 */
export async function resolveRequestDeviceIdentity(
  request: NextRequest
): Promise<BrowserDeviceIdentity> {
  const existingCookie = request.cookies.get(DEVICE_COOKIE_NAME)?.value;
  const verified = verifySignedDeviceToken(existingCookie);

  let rawToken: string;
  let isNewCookie = false;
  if (verified) {
    rawToken = verified;
  } else {
    const newUuid = crypto.randomUUID().replace(/-/g, "");
    rawToken = signDeviceUuid(newUuid);
    isNewCookie = true;
  }

  const tokenHash = computeDeviceTokenHash(rawToken);
  const clientIp = extractIpFromHeaders(request.headers);
  const lanMac = await tryLookupLanArpMac(clientIp);
  const deviceCode = formatHexAsMacId(tokenHash);
  const userAgentSummary = summarizeUserAgent(request.headers.get("user-agent"));

  return {
    rawToken,
    isNewCookie,
    tokenHash,
    deviceCode,
    clientIp,
    lanMac,
    userAgentSummary,
  };
}

export function attachDeviceCookieToResponse(
  response: NextResponse,
  identity: BrowserDeviceIdentity,
  requestHeaders?: { get(name: string): string | null } | null
): NextResponse {
  if (identity.isNewCookie) {
    const expires = new Date(Date.now() + DEVICE_COOKIE_MAX_AGE_MS);
    response.cookies.set({
      name: DEVICE_COOKIE_NAME,
      value: identity.rawToken,
      httpOnly: true,
      secure: shouldUseSecureCookie(requestHeaders),
      sameSite: "lax",
      path: "/",
      expires,
    });
  }
  return response;
}

/**
 * Dùng trong Server Actions (như loginAction): tự đọc hoặc khởi tạo cookie định danh máy ngay trên trình duyệt
 */
export async function ensureServerActionDeviceIdentity(): Promise<BrowserDeviceIdentity> {
  const cookieStore = await cookies();
  const h = await headers();

  const existingCookie = cookieStore.get(DEVICE_COOKIE_NAME)?.value;
  const verified = verifySignedDeviceToken(existingCookie);

  let rawToken: string;
  let isNewCookie = false;
  if (verified) {
    rawToken = verified;
  } else {
    const newUuid = crypto.randomUUID().replace(/-/g, "");
    rawToken = signDeviceUuid(newUuid);
    isNewCookie = true;
    cookieStore.set(DEVICE_COOKIE_NAME, rawToken, {
      expires: new Date(Date.now() + DEVICE_COOKIE_MAX_AGE_MS),
      httpOnly: true,
      secure: shouldUseSecureCookie(h),
      sameSite: "lax",
      path: "/",
    });
  }

  const tokenHash = computeDeviceTokenHash(rawToken);
  const clientIp = extractIpFromHeaders(h);
  const lanMac = await tryLookupLanArpMac(clientIp);
  const deviceCode = formatHexAsMacId(tokenHash);
  const userAgentSummary = summarizeUserAgent(h.get("user-agent"));

  return {
    rawToken,
    isNewCookie,
    tokenHash,
    deviceCode,
    clientIp,
    lanMac,
    userAgentSummary,
  };
}

export const DEVICE_COOKIE_NAME = "nas_dev_id";

function getDeviceSecretBytes(): Uint8Array {
  const secret =
    process.env.JWT_SECRET?.trim() ||
    "daiphat-nas-device-binding-secret-2026";
  return new TextEncoder().encode(secret);
}

function bufferToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Xác thực chữ ký HMAC của cookie định danh máy (nas_dev_id) và tính SHA-256 tokenHash
 * dùng Web Crypto API chuẩn (chạy được cả trên Edge Runtime lẫn Node.js Runtime).
 */
export async function verifyAndHashDeviceCookieEdge(
  rawCookie?: string | null
): Promise<string | null> {
  if (!rawCookie || !rawCookie.includes(".")) return null;
  const [uuid, sig] = rawCookie.split(".");
  if (!uuid || !sig || uuid.length < 16 || sig.length !== 32) return null;

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      getDeviceSecretBytes() as BufferSource,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const macBuf = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`nas-dev:${uuid}`)
    );
    const expectedSig = bufferToHex(macBuf).slice(0, 32);
    if (!timingSafeHexEqual(sig.toLowerCase(), expectedSig.toLowerCase())) {
      return null;
    }

    const hashBuf = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(rawCookie)
    );
    return bufferToHex(hashBuf);
  } catch {
    return null;
  }
}

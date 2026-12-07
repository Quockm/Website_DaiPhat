import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { ingestZaloWebhookEvent } from "@/actions/zalo-chat";
import { getDbConnection } from "@/lib/db";

export const dynamic = "force-dynamic";

// Zalo Developers ping GET khi kiểm tra trạng thái hoạt động của Webhook URL
export async function GET() {
  return NextResponse.json(
    { status: "ok", service: "DaiPhat Zalo OA Webhook" },
    { status: 200 }
  );
}

// Nhận toàn bộ sự kiện thời gian thực từ Zalo OA (user_send_text, user_send_image, oa_send_text, follow...)
export async function POST(req: NextRequest) {
  try {
    const rawText = await req.text();
    if (!rawText) {
      return NextResponse.json({ message: "empty" }, { status: 200 });
    }

    const payload = JSON.parse(rawText);

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const cfgRes = await pool
      .request()
      .query("SELECT TOP 1 AppID FROM ZaloZNS_Config ORDER BY ID ASC");
    const cfg = cfgRes.recordset[0];

    if (
      cfg?.AppID &&
      payload?.app_id &&
      String(payload.app_id).trim() !== String(cfg.AppID).trim()
    ) {
      return NextResponse.json({ message: "app_id mismatch" }, { status: 200 });
    }

    // Nếu cấu hình ZALO_OA_WEBHOOK_SECRET trong .env thì xác thực chữ ký MAC X-ZEvent-Signature của Zalo
    const oaWebhookSecret = (process.env.ZALO_OA_WEBHOOK_SECRET || "").trim();
    const signatureHeader = req.headers.get("x-zevent-signature") || "";
    if (oaWebhookSecret && payload?.app_id && payload?.timestamp) {
      const cleanSig = signatureHeader.replace(/^mac=/i, "").trim().toLowerCase();
      const expectedMac = crypto
        .createHash("sha256")
        .update(`${payload.app_id}${rawText}${payload.timestamp}${oaWebhookSecret}`)
        .digest("hex")
        .toLowerCase();

      if (
        !cleanSig ||
        cleanSig.length !== expectedMac.length ||
        !crypto.timingSafeEqual(Buffer.from(cleanSig), Buffer.from(expectedMac))
      ) {
        return NextResponse.json({ error: 1, message: "invalid signature" }, { status: 401 });
      }
    }

    await ingestZaloWebhookEvent(payload);

    return NextResponse.json({ error: 0, message: "ok" }, { status: 200 });
  } catch (err: any) {
    console.error("Zalo Webhook error:", err);
    return NextResponse.json({ error: 0, message: "logged" }, { status: 200 });
  }
}

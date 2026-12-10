import { NextRequest } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import {
  getCheckinRealtimeBus,
  type CheckinRealtimePayload,
} from "@/lib/testing-checkin-events-bus";
import { normalizeTestingDateVariants } from "@/lib/testing-logic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireModulePermission(["checkin_sat_hach", "sat_hach"]);
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        status: "error",
        message: err?.message || "Không có quyền kết nối luồng Check-in.",
      }),
      {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const rawDate = req.nextUrl.searchParams.get("examDate") || "";
  const filterIso = rawDate
    ? normalizeTestingDateVariants(rawDate.split("|")[0].trim()).iso
    : "";

  const encoder = new TextEncoder();
  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const bus = getCheckinRealtimeBus();
      let closed = false;

      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      // Gửi sự kiện connected mở luồng ngay lập tức
      safeEnqueue(
        `event: connected\ndata: ${JSON.stringify({
          ok: true,
          filterIso,
          ts: Date.now(),
        })}\n\n`
      );

      const onCheckinChange = (payload: CheckinRealtimePayload) => {
        if (filterIso && payload.examDate && payload.examDate !== filterIso) {
          return;
        }
        safeEnqueue(`event: checkin-change\ndata: ${JSON.stringify(payload)}\n\n`);
      };

      bus.on("checkin-change", onCheckinChange);

      const heartbeat = setInterval(() => {
        safeEnqueue(`: ping ${Date.now()}\n\n`);
      }, 15000);

      cleanupFn = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        bus.off("checkin-change", onCheckinChange);
        try {
          controller.close();
        } catch {
          // ignore
        }
      };

      req.signal.addEventListener("abort", () => {
        if (cleanupFn) cleanupFn();
      });
    },
    cancel() {
      if (cleanupFn) cleanupFn();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

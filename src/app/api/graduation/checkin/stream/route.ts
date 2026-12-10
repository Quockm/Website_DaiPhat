import { NextRequest } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import {
  getGraduationCheckinRealtimeBus,
  type GraduationCheckinRealtimePayload,
} from "@/lib/graduation-checkin-events-bus";
import { toIsoYmd } from "@/lib/date-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireModulePermission(["checkin_tot_nghiep", "tot_nghiep"]);
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        status: "error",
        message:
          err?.message || "Không có quyền kết nối luồng Checkin Tốt Nghiệp.",
      }),
      {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const rawDate = req.nextUrl.searchParams.get("examDate") || "";
  const filterIso = rawDate ? toIsoYmd(rawDate, true) || rawDate.trim() : "";

  const encoder = new TextEncoder();
  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const bus = getGraduationCheckinRealtimeBus();
      let closed = false;

      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      safeEnqueue(
        `event: connected\ndata: ${JSON.stringify({
          ok: true,
          filterIso,
          ts: Date.now(),
        })}\n\n`
      );

      const onGradChange = (payload: GraduationCheckinRealtimePayload) => {
        if (
          filterIso &&
          payload.examDateIso &&
          payload.examDateIso !== filterIso
        ) {
          return;
        }
        safeEnqueue(
          `event: grad-checkin-change\ndata: ${JSON.stringify(payload)}\n\n`
        );
      };

      bus.on("grad-checkin-change", onGradChange);

      const heartbeat = setInterval(() => {
        safeEnqueue(`: ping ${Date.now()}\n\n`);
      }, 15000);

      cleanupFn = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        bus.off("grad-checkin-change", onGradChange);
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

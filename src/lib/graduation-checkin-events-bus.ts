import { EventEmitter } from "events";

export interface GraduationCheckinRealtimePayload {
  examDateIso: string;
  action:
    | "checkin_scan"
    | "approve_update"
    | "bulk_approve"
    | "parallel_toggle"
    | "bill_update"
    | "reprint_bill"
    | "fee_config"
    | "resequence_stt"
    | "roster_sync"
    | "reset";
  cccd?: string;
  stt?: number;
  timestamp: number;
}

const globalForGradBus = globalThis as unknown as {
  __graduationCheckinRealtimeBus?: EventEmitter;
};

export function getGraduationCheckinRealtimeBus(): EventEmitter {
  if (!globalForGradBus.__graduationCheckinRealtimeBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForGradBus.__graduationCheckinRealtimeBus = emitter;
  }
  return globalForGradBus.__graduationCheckinRealtimeBus;
}

export function broadcastGraduationCheckinUpdate(
  payload: Omit<GraduationCheckinRealtimePayload, "timestamp">
) {
  try {
    const bus = getGraduationCheckinRealtimeBus();
    bus.emit("grad-checkin-change", {
      ...payload,
      timestamp: Date.now(),
    } satisfies GraduationCheckinRealtimePayload);
  } catch {
    // ignore broadcast error
  }
}

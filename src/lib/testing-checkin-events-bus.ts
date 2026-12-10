import { EventEmitter } from "events";

export interface CheckinRealtimePayload {
  examDate: string;
  action:
    | "gate_scan"
    | "status_update"
    | "bulk_update"
    | "manual_add"
    | "reset";
  cccd?: string;
  station?: "LT" | "TH";
  timestamp: number;
}

const globalForBus = globalThis as unknown as {
  __testingCheckinRealtimeBus?: EventEmitter;
};

export function getCheckinRealtimeBus(): EventEmitter {
  if (!globalForBus.__testingCheckinRealtimeBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForBus.__testingCheckinRealtimeBus = emitter;
  }
  return globalForBus.__testingCheckinRealtimeBus;
}

export function broadcastCheckinUpdate(
  payload: Omit<CheckinRealtimePayload, "timestamp">
) {
  try {
    const bus = getCheckinRealtimeBus();
    bus.emit("checkin-change", {
      ...payload,
      timestamp: Date.now(),
    } satisfies CheckinRealtimePayload);
  } catch {
    // ignore broadcast error
  }
}

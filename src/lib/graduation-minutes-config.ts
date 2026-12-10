export type GraduationMinutesDocType = "TONG_HOP" | "THUC_HANH" | "CA_HAI";
export type GraduationMinutesOutputFormat = "MERGED_DOCX" | "ZIP";
export type CourseLabelMode = "TEN_KHOA" | "MA_KHOA" | "CA_HAI";

export interface TheoryMaxScoreConfig {
  B01: number;
  B: number;
  C1: number;
  C: number;
  D_E: number;
}

export const DEFAULT_THEORY_MAX_SCORES: TheoryMaxScoreConfig = {
  B01: 30,
  B: 30,
  C1: 35,
  C: 40,
  D_E: 45,
};

export function normalizeDisplayHangForMinutes(
  rawHang?: string | null,
  maKhoa?: string | null
): string {
  const h = String(rawHang || "").trim().toUpperCase();
  const k = String(maKhoa || "").trim().toUpperCase();
  if (
    h === "B-TD" ||
    h === "BSTD" ||
    h === "B1" ||
    h === "B.01" ||
    h === "B01"
  ) {
    return "B01";
  }
  if (h === "B-SS" || h === "BSS") {
    if (k.includes("B2")) return "B2";
    return "B";
  }
  if (h) return h;
  if (k.includes("B01") || k.includes("B1")) return "B01";
  if (k.includes("C1")) return "C1";
  if (k.includes("B2")) return "B2";
  return "B";
}

export function sanitizeTheoryMaxScoreConfig(
  raw?: Partial<Record<keyof TheoryMaxScoreConfig, any>> | null
): TheoryMaxScoreConfig {
  const parsePosInt = (val: any, fallback: number): number => {
    const n = Number(val);
    if (Number.isFinite(n) && n >= 1 && n <= 1000) {
      return Math.round(n);
    }
    return fallback;
  };
  return {
    B01: parsePosInt(raw?.B01, DEFAULT_THEORY_MAX_SCORES.B01),
    B: parsePosInt(raw?.B, DEFAULT_THEORY_MAX_SCORES.B),
    C1: parsePosInt(raw?.C1, DEFAULT_THEORY_MAX_SCORES.C1),
    C: parsePosInt(raw?.C, DEFAULT_THEORY_MAX_SCORES.C),
    D_E: parsePosInt(raw?.D_E, DEFAULT_THEORY_MAX_SCORES.D_E),
  };
}

export function resolveTheoryMaxScoreForHang(
  rawHang?: string | null,
  maKhoa?: string | null,
  config?: Partial<TheoryMaxScoreConfig> | null
): number {
  const cfg = sanitizeTheoryMaxScoreConfig(config);
  const h = normalizeDisplayHangForMinutes(rawHang, maKhoa).toUpperCase();
  if (h === "B01" || h === "B1") return cfg.B01;
  if (h === "C1") return cfg.C1;
  if (h.startsWith("D") || h.startsWith("E") || h.endsWith("E")) {
    return cfg.D_E;
  }
  if (h === "C") return cfg.C;
  return cfg.B;
}

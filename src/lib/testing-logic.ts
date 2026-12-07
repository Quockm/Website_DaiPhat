import { cleanCccd, isMotoHang, parseNdshSubjects } from "@/lib/testing-utils";

export type TestingOutcomeStatus = "ĐẠT" | "VẮNG" | "RỚT" | "";

export interface NormalizedDateVariants {
  iso: string;
  dmyDash: string;
  dmySlash: string;
  variants: string[];
}

function pad2(n: number | string): string {
  return String(n).padStart(2, "0");
}

/**
 * Chuẩn hóa mọi định dạng ngày thi (YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY, hoặc M-D-YY từ Excel)
 */
export function normalizeTestingDateVariants(raw?: string | null): NormalizedDateVariants {
  const s = String(raw || "").trim().split(" ")[0];
  if (!s) return { iso: "", dmyDash: "", dmySlash: "", variants: [] };

  let y = 0;
  let m = 0;
  let d = 0;

  // YYYY-MM-DD or YYYY/MM/DD
  const ymd = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    y = Number(ymd[1]);
    m = Number(ymd[2]);
    d = Number(ymd[3]);
  } else {
    // DD-MM-YYYY or DD/MM/YYYY
    const dmy4 = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy4) {
      const p1 = Number(dmy4[1]);
      const p2 = Number(dmy4[2]);
      y = Number(dmy4[3]);
      if (p1 > 12) {
        d = p1;
        m = p2;
      } else if (p2 > 12) {
        // US M/D/YYYY fallback if second token > 12
        m = p1;
        d = p2;
      } else {
        d = p1;
        m = p2;
      }
    } else {
      // 2-digit year fallback from SheetJS (e.g., 9-18-26 or 18-09-26)
      const shortY = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2})$/);
      if (shortY) {
        const p1 = Number(shortY[1]);
        const p2 = Number(shortY[2]);
        y = 2000 + Number(shortY[3]);
        if (p2 > 12) {
          m = p1;
          d = p2;
        } else {
          d = p1;
          m = p2;
        }
      }
    }
  }

  if (y < 1990 || m < 1 || m > 12 || d < 1 || d > 31) {
    return { iso: s, dmyDash: s, dmySlash: s, variants: [s] };
  }

  const iso = `${y}-${pad2(m)}-${pad2(d)}`;
  const dmyDash = `${pad2(d)}-${pad2(m)}-${y}`;
  const dmySlash = `${pad2(d)}/${pad2(m)}/${y}`;
  const variants = Array.from(new Set([iso, dmyDash, dmySlash, s]));
  return { iso, dmyDash, dmySlash, variants };
}

export function isSameTestingDate(a?: string | null, b?: string | null): boolean {
  const va = normalizeTestingDateVariants(a);
  const vb = normalizeTestingDateVariants(b);
  if (!va.iso || !vb.iso) return false;
  return va.iso === vb.iso;
}

export function isMotoTestingClass(hang?: string | null): boolean {
  return isMotoHang(hang || "");
}

function classifySingleSubject(resultRaw?: string | null, scoreRaw?: string | null): "PASS" | "FAIL" | "ABSENT" | "SKIP" {
  const r = String(resultRaw || "").normalize("NFC").trim().toLowerCase();
  const sc = String(scoreRaw || "").normalize("NFC").trim().toLowerCase();

  if (r.includes("vắng") || sc.includes("vắng")) return "ABSENT";
  if (
    r.includes("rớt") ||
    r.includes("trượt") ||
    r.includes("không") ||
    r.includes("hỏng") ||
    r.includes("liệt")
  ) {
    return "FAIL";
  }
  if (r.includes("đạt")) return "PASS";
  return "SKIP";
}

export interface EvaluatedKqshOutcome {
  status: TestingOutcomeStatus;
  displayLabel: string;
  failureSummary: string;
  recommendedRetakeNdsh: string;
  ltState: "PASS" | "FAIL" | "ABSENT" | "SKIP";
  mpState: "PASS" | "FAIL" | "ABSENT" | "SKIP";
  hinhState: "PASS" | "FAIL" | "ABSENT" | "SKIP";
  duongState: "PASS" | "FAIL" | "ABSENT" | "SKIP";
}

/**
 * Phân tích chuẩn kết quả KQSH từ file Excel của Hội đồng sát hạch:
 * - Bóc tách ĐẠT / VẮNG / RỚT
 * - Tổng hợp chi tiết môn vắng/rớt cho Kho VR SH
 * - Tự tính gợi ý NDSH thi lại cho kỳ kế tiếp
 */
export function evaluateKqshOutcome(row: {
  hang?: string | null;
  ndsh?: string | null;
  score_lt?: string | null;
  result_lt?: string | null;
  score_mp?: string | null;
  result_mp?: string | null;
  score_hinh?: string | null;
  result_hinh?: string | null;
  score_duong?: string | null;
  result_duong?: string | null;
  kq_final?: string | null;
}): EvaluatedKqshOutcome {
  const isMoto = isMotoTestingClass(row.hang);
  const ltState = classifySingleSubject(row.result_lt, row.score_lt);
  const mpState = classifySingleSubject(row.result_mp, row.score_mp);
  const hinhState = classifySingleSubject(row.result_hinh, row.score_hinh);
  const duongState = isMoto ? "SKIP" : classifySingleSubject(row.result_duong, row.score_duong);

  const finalText = String(row.kq_final || "").normalize("NFC").trim();
  const finalLower = finalText.toLowerCase();

  const states = [ltState, mpState, hinhState, duongState];
  let status: TestingOutcomeStatus = "";

  // Quy tắc ưu tiên: Có bất kỳ môn nào Vắng hoặc kết luận chứa chữ "vắng" => VẮNG
  if (states.includes("ABSENT") || finalLower.includes("vắng")) {
    status = "VẮNG";
  } else if (
    states.includes("FAIL") ||
    finalLower.includes("rớt") ||
    finalLower.includes("trượt") ||
    finalLower.includes("không") ||
    finalLower.includes("hỏng")
  ) {
    status = "RỚT";
  } else if (
    (finalLower.includes("đạt") && !finalLower.includes("không")) ||
    states.some((s) => s === "PASS")
  ) {
    status = "ĐẠT";
  }

  // Xây dựng mô tả chi tiết cho Kho Vắng Rớt SH
  const passedParts: string[] = [];
  const badParts: string[] = [];

  const pushPart = (st: "PASS" | "FAIL" | "ABSENT" | "SKIP", label: string) => {
    if (st === "PASS") passedParts.push(label);
    else if (st === "ABSENT") badParts.push(`Vắng ${label}`);
    else if (st === "FAIL") badParts.push(`Rớt ${label}`);
  };

  pushPart(ltState, "LT");
  pushPart(mpState, "MP");
  pushPart(hinhState, "Hình");
  if (!isMoto) pushPart(duongState, "Đường");

  let failureSummary = "";
  if (status === "ĐẠT") {
    failureSummary = "Đạt sát hạch";
  } else if (badParts.length > 0) {
    failureSummary =
      passedParts.length > 0
        ? `${badParts.join(", ")} (Đã đạt: ${passedParts.join("+")})`
        : badParts.join(", ");
  } else if (finalText) {
    failureSummary = finalText;
  } else if (status === "VẮNG") {
    failureSummary = "Vắng SH";
  } else if (status === "RỚT") {
    failureSummary = "Rớt SH";
  }

  // Tính gợi ý Nội dung sát hạch (NDSH) cho kỳ thi lại kế tiếp
  let recommendedRetakeNdsh = "";
  if (status === "VẮNG" || status === "RỚT") {
    const subj = parseNdshSubjects(row.ndsh || "", row.hang || "");
    const hasMpInExam =
      mpState !== "SKIP" ||
      String(row.ndsh || "")
        .toUpperCase()
        .includes("M");

    const retakeTokens: string[] = [];
    if (subj.hasLT && ltState !== "PASS") retakeTokens.push("L");
    if (!isMoto && hasMpInExam && mpState !== "PASS") retakeTokens.push("M");
    if (subj.hasHinh && hinhState !== "PASS") retakeTokens.push("H");
    if (!isMoto && subj.hasDuong && duongState !== "PASS") retakeTokens.push("Đ");

    if (retakeTokens.length > 0) {
      recommendedRetakeNdsh = `SH lại ${retakeTokens.join("+")}`;
    } else {
      recommendedRetakeNdsh = isMoto ? "SH lại L+H" : "SH lại L+H+Đ";
    }
  }

  const displayLabel =
    status === "ĐẠT"
      ? "ĐẠT"
      : status === "VẮNG"
      ? "VẮNG"
      : status === "RỚT"
      ? "RỚT"
      : "";

  return {
    status,
    displayLabel,
    failureSummary,
    recommendedRetakeNdsh,
    ltState,
    mpState,
    hinhState,
    duongState,
  };
}

export { cleanCccd };

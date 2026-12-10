/**
 * Bộ quy tắc nghiệp vụ chuẩn cho phân hệ Thi Tốt Nghiệp (Ô tô & Mô tô)
 * Dùng chung cho cả Server Actions và Client Components để đảm bảo đồng nhất 100%.
 */

export interface GraduationPassThresholds {
  isMoto: boolean;
  luatMin: number;
  luatMax: number;
  moPhongMin: number; // 0 nếu miễn (Mô tô)
  moPhongMax: number;
  hinhMin: number;
  hinhMax: number;
  duongMin: number; // 0 nếu miễn (Mô tô)
  duongMax: number;
}

export function isMotoGraduationClass(
  rawHang?: string | null,
  rawKhoa?: string | null
): boolean {
  const h = String(rawHang || "").trim().toUpperCase();
  if (h) {
    if (["A1", "A", "A2", "A1M", "AM", "MOTO"].includes(h) || h.startsWith("A")) {
      return true;
    }
    return false;
  }
  const k = String(rawKhoa || "").trim().toUpperCase();
  if (!k) return false;
  return (
    k.includes("A1") ||
    k.startsWith("79162K") ||
    (/\bA\b|-A$|_A$/i.test(k) && !k.includes("B") && !k.includes("C"))
  );
}

/**
 * Kiểm tra hồ sơ / khóa có thuộc Trung tâm Tiến Thành (hoặc đơn vị ngoài Đại Phát) hay không.
 * Quy tắc nghiệp vụ: Thi Tốt nghiệp & Check-in Tốt nghiệp CHỈ áp dụng cho học viên Ô tô của Đại Phát.
 */
export function isTienThanhGraduationCenter(
  rawSchool?: string | null,
  rawKhoa?: string | null
): boolean {
  const s = String(rawSchool || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .trim()
    .toLowerCase();
  if (s && (s.includes("tien thanh") || s === "tt" || s.includes("tt gdnn tien thanh"))) {
    return true;
  }
  const k = String(rawKhoa || "").trim().toUpperCase();
  if (k.startsWith("79162")) {
    return true;
  }
  return false;
}

export function isDaiPhatOtoGraduationStudent(params: {
  hang?: string | null;
  khoa?: string | null;
  school?: string | null;
}): boolean {
  if (isMotoGraduationClass(params.hang, params.khoa)) return false;
  if (isTienThanhGraduationCenter(params.school, params.khoa)) return false;
  return true;
}

export function parseFlexibleGradDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const clean = String(dateStr).trim().split(/[T\s]/)[0];
  if (!clean) return null;
  const dmy = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const dt = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    return isNaN(dt.getTime()) ? null : dt;
  }
  const ymd = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    const dt = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
    return isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

/**
 * Xét điều kiện dự thi Tốt nghiệp chuẩn theo từng Hạng:
 * - Hạng Mô tô (A1, A, A2): Kiểm tra Lý thuyết (has_5_pdf_lt); miễn File DAT, Mô phỏng và Xăng/Dầu.
 * - Hạng Ô tô (B01/B-TD, B/B-SS, C1, C, D...): Kiểm tra đủ cả 4 mục (5 PDF LT + File DAT + File Mô phỏng + Đủ Xăng/Dầu)
 *   và ngày hoàn thành hồ sơ <= ngày thi dự kiến (nếu có).
 */
export function evaluateGraduationEligibility(
  st: {
    hang?: string | null;
    khoa?: string | null;
    has_5_pdf_lt?: boolean | number | null;
    has_file_dat?: boolean | number | null;
    has_file_mp?: boolean | number | null;
    has_xang_dau?: boolean | number | null;
    file_completion_date?: string | null;
    exam_date?: string | null;
  },
  targetExamDate?: string | null
): {
  isEligible: boolean;
  isMoto: boolean;
  missingReasons: string[];
} {
  const isMoto = isMotoGraduationClass(st.hang, st.khoa);
  const missingReasons: string[] = [];

  if (!st.has_5_pdf_lt) {
    missingReasons.push(isMoto ? "Hồ sơ Lý thuyết" : "5 PDF Lý thuyết");
  }

  if (!isMoto) {
    if (!st.has_file_dat) missingReasons.push("File DAT");
    if (!st.has_file_mp) missingReasons.push("File Mô phỏng");
    if (!st.has_xang_dau) missingReasons.push("Đủ Xăng/Dầu");
  }

  const effectiveExamDate = targetExamDate || st.exam_date;
  if (effectiveExamDate && st.file_completion_date) {
    const compDt = parseFlexibleGradDate(st.file_completion_date);
    const examDt = parseFlexibleGradDate(effectiveExamDate);
    if (compDt && examDt && compDt.getTime() > examDt.getTime()) {
      missingReasons.push("Ngày hoàn tất HS sau ngày thi");
    }
  }

  return {
    isEligible: missingReasons.length === 0,
    isMoto,
    missingReasons,
  };
}

/**
 * Ngưỡng điểm chuẩn theo từng Hạng đào tạo
 */
export function getGraduationThresholds(
  rawHang?: string | null,
  rawKhoa?: string | null
): GraduationPassThresholds {
  const isMoto = isMotoGraduationClass(rawHang, rawKhoa);
  const h = String(rawHang || "").trim().toUpperCase();

  if (isMoto) {
    const isA1 = h === "A1" || h === "A1M" || h === "AM" || !h;
    return {
      isMoto: true,
      luatMin: isA1 ? 21 : 23,
      luatMax: 25,
      moPhongMin: 0,
      moPhongMax: 0,
      hinhMin: 80,
      hinhMax: 100,
      duongMin: 0,
      duongMax: 0,
    };
  }

  if (h.includes("C") && !h.includes("C1")) {
    return {
      isMoto: false,
      luatMin: 36,
      luatMax: 40,
      moPhongMin: 35,
      moPhongMax: 50,
      hinhMin: 80,
      hinhMax: 100,
      duongMin: 80,
      duongMax: 100,
    };
  }

  if (h.includes("C1")) {
    return {
      isMoto: false,
      luatMin: 32,
      luatMax: 35,
      moPhongMin: 35,
      moPhongMax: 50,
      hinhMin: 80,
      hinhMax: 100,
      duongMin: 80,
      duongMax: 100,
    };
  }

  if (h.startsWith("D") || h.startsWith("E")) {
    return {
      isMoto: false,
      luatMin: 41,
      luatMax: 45,
      moPhongMin: 35,
      moPhongMax: 50,
      hinhMin: 80,
      hinhMax: 100,
      duongMin: 80,
      duongMax: 100,
    };
  }

  // Mặc định hạng B01 / B-TD / B / B-SS / B2
  return {
    isMoto: false,
    luatMin: 27,
    luatMax: 30,
    moPhongMin: 35,
    moPhongMax: 50,
    hinhMin: 80,
    hinhMax: 100,
    duongMin: 80,
    duongMax: 100,
  };
}

/**
 * Tự động đánh giá kết quả chung (ĐẠT / RỚT / VẮNG) dựa trên điểm các môn đã nhập
 */
export function evaluateAutoGraduationOutcome(params: {
  hang?: string | null;
  khoa?: string | null;
  diem_luat?: string | number | null;
  diem_mo_phong?: string | number | null;
  diem_hinh?: string | number | null;
  diem_duong?: string | number | null;
}): "ĐẠT" | "RỚT" | "VẮNG" | "" {
  const th = getGraduationThresholds(params.hang, params.khoa);

  const rawLuat = String(params.diem_luat ?? "").trim();
  const rawMp = String(params.diem_mo_phong ?? "").trim();
  const rawHinh = String(params.diem_hinh ?? "").trim();
  const rawDuong = String(params.diem_duong ?? "").trim();

  const activeInputs = th.isMoto
    ? [rawLuat, rawHinh]
    : [rawLuat, rawMp, rawHinh, rawDuong];

  // Nếu chưa nhập điểm môn nào
  if (activeInputs.every((v) => !v)) return "";

  // Nếu bất kỳ môn nào ghi "V", "VẮNG", "VANG"
  if (
    activeInputs.some((v) => {
      const up = v.toUpperCase();
      return up === "V" || up.includes("VẮNG") || up.includes("VANG");
    })
  ) {
    return "VẮNG";
  }

  const parseScore = (s: string): number | null => {
    if (!s) return null;
    // Hỗ trợ cả dạng "28/30" -> lấy 28
    const clean = s.split("/")[0].replace(",", ".").trim();
    const num = Number(clean);
    return Number.isFinite(num) ? num : null;
  };

  const nLuat = parseScore(rawLuat);
  const nMp = parseScore(rawMp);
  const nHinh = parseScore(rawHinh);
  const nDuong = parseScore(rawDuong);

  // Kiểm tra môn rớt ngay cả khi mới nhập 1 phần
  const checkSubjectPass = (score: number | null, minStd: number, isTenScaleFallback = true) => {
    if (score === null) return null;
    // Nếu người chấm nhập thang 10 nội bộ (VD: 5..10 cho môn chuẩn >= 21..80):
    // Điểm < 5 chắc chắn rớt ở mọi thang; điểm từ 5..10 chỉ áp dụng thang 10 nếu tất cả môn đều <= 10.
    if (score < minStd) {
      if (isTenScaleFallback && score >= 5 && score <= 10) return "MAYBE_TEN_SCALE";
      return false;
    }
    return true;
  };

  const allSmallTenScale = [nLuat, nMp, nHinh, nDuong]
    .filter((x): x is number => x !== null)
    .every((x) => x <= 10);

  const isPassScore = (score: number | null, minStd: number): boolean | null => {
    const res = checkSubjectPass(score, minStd, allSmallTenScale);
    if (res === "MAYBE_TEN_SCALE") return score !== null && score >= 5;
    return res;
  };

  const pLuat = isPassScore(nLuat, th.luatMin);
  const pHinh = isPassScore(nHinh, th.hinhMin);
  const pMp = th.isMoto ? true : isPassScore(nMp, th.moPhongMin);
  const pDuong = th.isMoto ? true : isPassScore(nDuong, th.duongMin);

  // Bất kỳ môn bắt buộc nào Rớt -> RỚT ngay
  if (pLuat === false || pHinh === false || pMp === false || pDuong === false) {
    return "RỚT";
  }

  // Đủ điểm đạt tất cả các môn bắt buộc -> ĐẠT
  if (pLuat === true && pHinh === true && pMp === true && pDuong === true) {
    return "ĐẠT";
  }

  return "";
}

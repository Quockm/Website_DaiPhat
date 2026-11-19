export interface SupervisionStudent {
  stt: string;
  sbd: string;
  name: string;
  dob: string;
  cccd: string;
  hang: string;
  school: string;
  ndsh: string;
  ghep: string;
  pet: string;
  note: string;
  gv: string;
  exam_date: string;
  score_lt?: string;
  result_lt?: string;
  score_hinh?: string;
  result_hinh?: string;
  score_duong?: string;
  result_duong?: string;
  kq_final?: string;
  score_time?: string;
}

export interface CheckinItem {
  idx: number;
  stt: string;
  sbd: string;
  name: string;
  time_s: string;
  stat: string;
  cccd: string;
  ndsh: string;
  hang: string;
  dob: string;
  ktra: string;
  ghep: string;
  note: string;
  loai: string;
  gv: string;
  approve_time: string;
  isNew?: boolean;
}

export interface CheckinStatusEntry {
  stat: string;
  time: string;
  approve_time: string;
}

export interface SupervisionCheckinData {
  lt_pending: CheckinItem[];
  lt_done: CheckinItem[];
  lt_error: CheckinItem[];
  th_pending: CheckinItem[];
  th_done: CheckinItem[];
  th_error: CheckinItem[];
  stats: {
    hs: number;
    scan: number;
    done: number;
  };
}

export interface SupervisionSnapshot {
  checkin: SupervisionCheckinData;
  students: SupervisionStudent[];
  status_map: Record<string, Record<string, CheckinStatusEntry>>;
  examDates?: string[];
  sheetConnected: boolean;
  sheetWarning?: string;
  updatedAt: string;
}

export function cleanCccd(val: unknown): string {
  if (val === null || val === undefined) return "";
  let s = String(val).trim();
  if (s.startsWith("'")) s = s.slice(1);
  if (s.endsWith(".0")) s = s.slice(0, -2);
  s = s.replace(/\s+/g, "");
  if (s && /^\d+$/.test(s) && (s.length === 9 || s.length === 11)) {
    s = "0" + s;
  }
  return s;
}

export function formatDob(val: string): string {
  const s = (val || "").trim();
  if (!s) return "";
  if (s.includes(" ") && s.includes("-")) {
    const part = s.split(" ")[0];
    const parts = part.split("-");
    if (parts.length === 3 && parts[0].length === 4) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  }
  return s;
}

export function isApprovedStatus(stat?: string): boolean {
  const u = (stat || "").trim().toUpperCase();
  return u === "DONE" || u === "OK" || u === "DUYỆT";
}

export function isMotoHang(hang?: string): boolean {
  const hUpper = (hang || "").toString().toUpperCase().trim();
  return hUpper === "A1" || hUpper === "A" || hUpper === "A2" || hUpper.startsWith("A");
}

export function isTienThanhSchool(school?: string): boolean {
  const s = (school || "").toUpperCase();
  return s.includes("TIẾN THÀNH") || s.includes("TIEN THANH") || s.includes("TT");
}

export function parseNdshSubjects(ndsh?: string, hang: string = "") {
  const isMoto = isMotoHang(hang);
  if (!ndsh || !ndsh.toString().trim()) {
    return { hasLT: true, hasTH: true, hasHinh: true, hasDuong: !isMoto, isMoto };
  }
  let s = ndsh.toString().normalize("NFC").toUpperCase().replace(/Ð/g, "Đ");
  const removePhrases = [
    "SÁT HẠCH LẠI",
    "SAT HACH LAI",
    "SÁT HẠCH",
    "SAT HACH",
    "LẦN ĐẦU",
    "LAN DAU",
    "TỒN ĐỌNG",
    "TON DONG",
    "SH LẠI",
    "SH LAI",
    "LẠI",
    "LAI",
    "MỚI",
    "MOI",
    "SH",
  ];
  for (const p of removePhrases) {
    s = s.replace(new RegExp(p, "g"), " ");
  }
  const tokens = s.split(/[\s,+\-\/()&]+/).filter(Boolean);
  if (tokens.length === 0) {
    return { hasLT: true, hasTH: true, hasHinh: true, hasDuong: !isMoto, isMoto };
  }

  const ltTokens = ["L", "LT", "LÝ", "LY", "THUYẾT", "THUYET", "LUẬT", "LUAT"];
  const hinhTokens = ["H", "HÌNH", "HINH", "SA", "TH", "THỰC", "THUC", "HÀNH", "HANH"];
  const duongTokens = ["Đ", "D", "ĐƯỜNG", "DUONG", "TH", "THỰC", "THUC", "HÀNH", "HANH"];

  const hasLT = tokens.some((t) => ltTokens.includes(t));
  const hasHinh = tokens.some((t) => hinhTokens.includes(t));
  const hasDuong = isMoto ? false : tokens.some((t) => duongTokens.includes(t));
  const hasTH = hasHinh || hasDuong || tokens.some((t) => ["Đ", "D", "ĐƯỜNG", "DUONG"].includes(t));

  if (!hasLT && !hasTH) {
    return { hasLT: true, hasTH: true, hasHinh: true, hasDuong: !isMoto, isMoto };
  }
  return { hasLT, hasTH, hasHinh, hasDuong, isMoto };
}

export function isRequiredSubject(
  ndsh: string | undefined,
  type: "lt" | "hinh" | "duong",
  hang: string = ""
): boolean {
  const subj = parseNdshSubjects(ndsh, hang);
  if (type === "lt") return subj.hasLT;
  if (type === "hinh") return subj.hasHinh;
  return subj.hasDuong;
}

export function hasGhepAndPet(
  item?: Partial<CheckinItem & SupervisionStudent> | null,
  student?: Partial<SupervisionStudent> | null
): boolean {
  const ghepVal = ((item && item.ghep) || (student && student.ghep) || "").toString().trim();
  const petVal = ((item && item.pet) || (student && student.pet) || "").toString().trim();
  const noteVal = ((item && item.note) || (student && student.note) || "").toString().trim();
  const ndshVal = ((student && student.ndsh) || (item && item.ndsh) || "").toString().trim();

  const hasGhep = Boolean(ghepVal) || Boolean(petVal) || /ghép|ghep|gtl/i.test(ndshVal);
  if (!hasGhep) return false;

  const petClassRegex = /\b(PET|B1|B2|B|C1|C|D1|D2|D|E|F[A-Z0-9]*)\b/i;
  const gplxNumRegex = /\b\d{9,12}\b/;
  const isOnlyMotoPet = /^\s*(\d+\s*)?\(?\s*A1?m?\s*\)?\s*$/i;

  if (petClassRegex.test(ghepVal) || petClassRegex.test(petVal)) {
    return true;
  }
  if (petVal && gplxNumRegex.test(petVal) && !isOnlyMotoPet.test(petVal) && !isOnlyMotoPet.test(ghepVal)) {
    return true;
  }
  if (ghepVal && gplxNumRegex.test(noteVal) && !isOnlyMotoPet.test(ghepVal)) {
    return true;
  }
  return false;
}

export function isGroup1Candidate(
  item?: Partial<CheckinItem & SupervisionStudent> | null,
  student?: Partial<SupervisionStudent> | null
): boolean {
  const hang = ((item && item.hang) || (student && student.hang) || "").toString().trim();
  let itemNdsh = ((item && item.ndsh) || "").toString().trim();
  if (itemNdsh && hang && itemNdsh.toUpperCase() === hang.toUpperCase()) {
    itemNdsh = "";
  }
  const ndshRaw = ((student && student.ndsh) || itemNdsh || "").toString().trim();
  const ndsh = ndshRaw.toLowerCase();
  const isRetake =
    ndsh.includes("lại") ||
    ndsh.includes("lai") ||
    ndsh.includes("vắng") ||
    ndsh.includes("vang") ||
    ndsh.includes("rớt") ||
    ndsh.includes("rot") ||
    ndsh.includes("trượt") ||
    ndsh.includes("truot") ||
    ndsh.includes("tồn") ||
    ndsh.includes("ton");
  const isNew = !ndsh || ndsh.includes("lần đầu") || ndsh.includes("lan dau") || !isRetake;
  const isGhepPet = hasGhepAndPet(item, student);

  let sClean = ndshRaw.normalize("NFC").toUpperCase().replace(/Ð/g, "Đ");
  [
    "SÁT HẠCH LẠI",
    "SAT HACH LAI",
    "SÁT HẠCH",
    "SAT HACH",
    "LẦN ĐẦU",
    "LAN DAU",
    "TỒN ĐỌNG",
    "TON DONG",
    "SH LẠI",
    "SH LAI",
    "LẠI",
    "LAI",
    "MỚI",
    "MOI",
    "SH",
  ].forEach((p) => {
    sClean = sClean.replace(new RegExp(p, "g"), " ");
  });
  const tokens = sClean.split(/[\s,+\-\/()&]+/).filter(Boolean);
  const explicitLT = tokens.some((t) => ["L", "LT", "LÝ", "LY", "LUẬT", "LUAT"].includes(t));
  const explicitHinh = tokens.some((t) => ["H", "HÌNH", "HINH", "SA", "TH", "THỰC", "THUC"].includes(t));
  const isLh = (explicitLT && explicitHinh) || /l\s*[\+,&]\s*h/i.test(ndsh);

  return isNew || isGhepPet || isLh;
}


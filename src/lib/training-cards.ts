import fs from "fs";
import os from "os";
import path from "path";
import sql from "mssql";
import sharp from "sharp";
import { getDbConnection } from "@/lib/db";
import { withPooledNasSftp } from "@/lib/nas-explorer";

// Thư mục lưu đệm các ảnh .jpg đã chuyển đổi từ .jp2 (nằm ở tmpdir để không kích hoạt hot-reload dev)
const JPG_CACHE_ROOT = path.join(os.tmpdir(), "daiphat_training_cards_jpg");

const ANH_CM_REL_DIR = "GPLX_DATA/GPLX_ANH/CSDT/ANH_CM";

const BC1_XML_DIRS = [
  "2. KET XUAT BC1/OTO",
  "10. KX BC1 FPT CŨ",
  "BC1 MAU",
  "7.KẾT XUẤT BC2 ĐI",
];

/**
 * Kiểm tra hạng xe hoặc mã khóa có phải Mô tô (A1, A, A2, Am, A1m) hay không.
 * Quy định nghiệp vụ: Chức năng Tạo thẻ đào tạo CHỈ tạo cho học viên Ô TÔ, KHÔNG tạo cho MÔ TÔ.
 */
export function isMotoCardHang(rawHang?: string | null): boolean {
  const up = String(rawHang || "").trim().toUpperCase();
  if (!up) return false;
  return up === "A" || up === "A1" || up === "A2" || up === "AM" || up === "A1M" || up.startsWith("A");
}

export function isMotoCardCourseOrFolder(
  rawHang?: string | null,
  maKhoaOrFolder?: string | null,
  tenKhoa?: string | null
): boolean {
  if (isMotoCardHang(rawHang)) return true;
  const code = String(maKhoaOrFolder || "").trim().toUpperCase();
  const name = String(tenKhoa || "").trim().toUpperCase();

  // Mã 79162K... hoặc 79106K25A... / 79106K26A... hoặc hậu tố -A1 / _A1 / -A là khóa Mô tô
  if (/^79162K/i.test(code)) return true;
  if (/^\d{5}K\d{2}A/i.test(code)) return true;
  if (/[-_](A1|A2|A|AM|A1M)$/i.test(code)) return true;
  if (/\b(MOTO|XE\s*MÁY|XE\s*MAY|A1)\b/i.test(name)) return true;
  return false;
}

export interface TrainingCardCourseOption {
  maKhoa: string;
  tenKhoa: string;
  nasFolderCode: string;
  hang: string;
  trungTam: string;
  tinhTrang: string;
  ngayKhaiGiang: string;
  hasNasFolder: boolean;
}

export interface TrainingCardStudentItem {
  stt: number;
  maDangKy: string;
  hoTen: string;
  cccd: string;
  ngaySinh: string;
  hang: string;
  hasPhoto: boolean;
  photoUrl: string | null;
  sourceExt: string;
}

export interface PreparedCourseCardsResult {
  maKhoa: string;
  tenKhoa: string;
  nasFolderCode: string;
  nasFolderPath: string;
  trungTam: string;
  defaultHeaderLine1: string;
  defaultHeaderLine2: string;
  hang: string;
  xmlSourceFile: string | null;
  nasFolderFound: boolean;
  totalStudents: number;
  matchedPhotoCount: number;
  convertedNewCount: number;
  students: TrainingCardStudentItem[];
  unmatchedPhotoFiles: string[];
  warning?: string;
}

function getBackupRootRemote(): string {
  const raw = (process.env.NAS_BACKUP_DIR || "/Backup_Server_D").trim();
  return ("/" + raw.replace(/\\/g, "/")).replace(/\/+/g, "/").replace(/\/$/, "") || "/Backup_Server_D";
}

export function extractBaseNasCourseCode(maKhoa: string): string {
  const trimmed = String(maKhoa || "").trim();
  // Tách hậu tố hạng cả dấu gạch dưới (_) lẫn gạch ngang (-) (VD: 79162K260013-A1, 79162K260001_A1 -> 79162K260013)
  return trimmed.replace(/[-_](A1|A2|A|B01|B1|B2|B|C1|C)$/i, "");
}

export function getNasFolderCandidates(maKhoa: string): string[] {
  const trimmed = String(maKhoa || "").trim();
  if (!trimmed) return [];
  const base = extractBaseNasCourseCode(trimmed);
  const candidates = new Set<string>([trimmed, base]);

  // Xử lý mã bị gõ thiếu 1 số 0 ở cụm 4 chữ số cuối (VD: 79162K26011-A1 -> base 79162K26011 -> 79162K260011)
  const shortSeqMatch = base.match(/^(\d{5}K\d{2})(\d{3})$/i);
  if (shortSeqMatch) {
    candidates.add(`${shortSeqMatch[1]}0${shortSeqMatch[2]}`);
  }

  // Xử lý khóa gộp dấu '+' (VD: 79106K25A070+71 -> 79106K25A070)
  if (base.includes("+")) {
    const firstPart = base.split("+")[0]?.trim();
    if (firstPart) candidates.add(firstPart);
  }

  return Array.from(candidates).filter(Boolean);
}

export function normalizeCardHang(rawHang?: string | null): string {
  const h = String(rawHang || "").trim();
  const up = h.toUpperCase();
  if (up === "AM" || up === "A1M") return "A1";
  if (up === "B-TD" || up === "BSTD" || up === "B1") return "B01";
  if (up === "B-SS" || up === "BSS" || up === "B2") return "B";
  return up || "B";
}

function sanitizeCacheSegment(seg: string): string {
  return String(seg || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function getCachedJpgPath(folderKey: string, studentPhotoKey: string): string {
  const safeFolder = sanitizeCacheSegment(folderKey);
  const safeFile = sanitizeCacheSegment(studentPhotoKey);
  const dir = path.join(JPG_CACHE_ROOT, safeFolder);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${safeFile}.jpg`);
}

/**
 * Giải mã đệm ảnh JPEG2000 (.jp2 / .j2k) hoặc ảnh thường sang chuẩn .JPG (sRGB, quality 92)
 */
export async function convertImageBufferToJpg(inputBuf: Buffer): Promise<Buffer> {
  if (!inputBuf || inputBuf.length < 4) {
    throw new Error("Dữ liệu ảnh rỗng hoặc bị hỏng.");
  }

  // Nếu đã là JPEG (FF D8) hoặc PNG (89 50 4E 47) hoặc WEBP (52 49 46 46) -> chuẩn hóa qua sharp
  const b0 = inputBuf[0];
  const b1 = inputBuf[1];
  const isJpeg = b0 === 0xff && b1 === 0xd8;
  const isPng = b0 === 0x89 && b1 === 0x50 && inputBuf[2] === 0x4e && inputBuf[3] === 0x47;
  const isRiff = b0 === 0x52 && b1 === 0x49 && inputBuf[2] === 0x46 && inputBuf[3] === 0x46;

  if (isJpeg || isPng || isRiff) {
    return await sharp(inputBuf)
      .rotate()
      .jpeg({ quality: 92, mozjpeg: true })
      .toBuffer();
  }

  // Định dạng JPEG 2000 (.jp2 / .j2k) -> giải mã bằng jpeg2000 (JpxImage) rồi xuất .jpg qua sharp
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { JpxImage } = require("jpeg2000");
  const jpx = new JpxImage();
  jpx.parse(inputBuf);

  const width: number = jpx.width;
  const height: number = jpx.height;
  const channels = (jpx.componentsCount || 3) as 1 | 2 | 3 | 4;

  if (!width || !height || !jpx.tiles || jpx.tiles.length === 0) {
    throw new Error("Không thể giải mã khung hình JPEG2000 (.jp2).");
  }

  let rawPixels: Uint8Array;
  if (jpx.tiles.length === 1) {
    rawPixels = Uint8Array.from(jpx.tiles[0].items);
  } else {
    rawPixels = new Uint8Array(width * height * channels);
    for (const tile of jpx.tiles) {
      const tw: number = tile.width;
      const th: number = tile.height;
      const tx: number = tile.left || 0;
      const ty: number = tile.top || 0;
      const items = tile.items;
      for (let row = 0; row < th; row++) {
        const dstY = ty + row;
        if (dstY >= height) break;
        for (let col = 0; col < tw; col++) {
          const dstX = tx + col;
          if (dstX >= width) break;
          const srcIdx = (row * tw + col) * channels;
          const dstIdx = (dstY * width + dstX) * channels;
          for (let c = 0; c < channels; c++) {
            rawPixels[dstIdx + c] = items[srcIdx + c];
          }
        }
      }
    }
  }

  return await sharp(Buffer.from(rawPixels), {
    raw: {
      width,
      height,
      channels,
    },
  })
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
}

function extractXmlTag(xmlBlock: string, tagName: string): string {
  const re = new RegExp(`<${tagName}>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = xmlBlock.match(re);
  if (!m) return "";
  return m[1]
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

interface ParsedXmlStudent {
  stt: number;
  maDangKy: string;
  hoTen: string;
  cccd: string;
  ngaySinh: string;
  hang: string;
  embeddedBase64?: string;
}

function parseBc1XmlContent(xmlContent: string): {
  courseHang: string;
  tenCsdt: string;
  students: ParsedXmlStudent[];
} {
  const khoaBlockMatch = xmlContent.match(/<KHOA_HOC>([\s\S]*?)<\/KHOA_HOC>/i);
  const khoaBlock = khoaBlockMatch ? khoaBlockMatch[1] : "";
  const rawCourseHang =
    extractXmlTag(khoaBlock, "HANG_GPLX") ||
    extractXmlTag(khoaBlock, "MA_HANG_DAO_TAO") ||
    "";
  const courseHang = normalizeCardHang(rawCourseHang);
  const tenCsdt = extractXmlTag(khoaBlock, "TEN_CSDT");

  const students: ParsedXmlStudent[] = [];
  const studentRe = /<NGUOI_LX>([\s\S]*?)<\/NGUOI_LX>/gi;
  let match: RegExpExecArray | null;
  let fallbackIdx = 1;

  while ((match = studentRe.exec(xmlContent)) !== null) {
    const block = match[1];
    const sttRaw = parseInt(extractXmlTag(block, "SO_TT"), 10);
    const maDangKy =
      extractXmlTag(block, "MA_DANG_KY") || extractXmlTag(block, "MA_DK");
    const hoTen = (
      extractXmlTag(block, "HO_VA_TEN_IN") ||
      extractXmlTag(block, "HO_VA_TEN") ||
      `${extractXmlTag(block, "HO_TEN_DEM")} ${extractXmlTag(block, "TEN")}`
    )
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
    const cccd = extractXmlTag(block, "SO_CMT");
    const ngaySinhRaw = extractXmlTag(block, "NGAY_SINH");
    let ngaySinh = ngaySinhRaw;
    if (/^\d{8}$/.test(ngaySinhRaw)) {
      ngaySinh = `${ngaySinhRaw.slice(6, 8)}-${ngaySinhRaw.slice(4, 6)}-${ngaySinhRaw.slice(0, 4)}`;
    }

    const stHangRaw =
      extractXmlTag(block, "HANG_GPLX") ||
      extractXmlTag(block, "MA_HANG_DAO_TAO") ||
      rawCourseHang;

    const b64 = extractXmlTag(block, "ANH_CHAN_DUNG").replace(/\s+/g, "");

    if (maDangKy || hoTen) {
      students.push({
        stt: !isNaN(sttRaw) && sttRaw > 0 ? sttRaw : fallbackIdx,
        maDangKy,
        hoTen,
        cccd,
        ngaySinh,
        hang: normalizeCardHang(stHangRaw || courseHang),
        embeddedBase64: b64.length > 100 ? b64 : undefined,
      });
      fallbackIdx++;
    }
  }

  students.sort((a, b) => a.stt - b.stt);
  return { courseHang, tenCsdt, students };
}

function normalizePersonKey(str: string): string {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

export async function listCoursesForTrainingCards(): Promise<{
  courses: TrainingCardCourseOption[];
  nasOnlyFolders: string[];
  nasOnline: boolean;
  nasError?: string;
}> {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  const dbRes = await pool.request().query(`
    SELECT
      LTRIM(RTRIM(MaKhoa)) as MaKhoa,
      ISNULL(LTRIM(RTRIM(TenKhoa)), LTRIM(RTRIM(MaKhoa))) as TenKhoa,
      ISNULL(LTRIM(RTRIM(Hang)), N'') as Hang,
      ISNULL(LTRIM(RTRIM(TrungTam)), N'Đại Phát') as TrungTam,
      ISNULL(LTRIM(RTRIM(TinhTrang)), N'') as TinhTrang,
      ISNULL(LTRIM(RTRIM(NgayKhaiGiang)), N'') as NgayKhaiGiang
    FROM App_Khoa
    WHERE LTRIM(RTRIM(MaKhoa)) != N'79106K26B00XX'
    ORDER BY Id DESC
  `);

  const nasFoldersSet = new Set<string>();
  let nasOnline = false;
  let nasError: string | undefined;

  try {
    const backupRoot = getBackupRootRemote();
    const anhCmRemote = path.posix.join(backupRoot, ANH_CM_REL_DIR);
    await withPooledNasSftp(async (sftp) => {
      const exists = await sftp.exists(anhCmRemote);
      if (exists === "d") {
        const list = await sftp.list(anhCmRemote);
        for (const item of list) {
          if (item.type === "d" && item.name && !item.name.startsWith(".") && !item.name.startsWith("#")) {
            nasFoldersSet.add(item.name.trim());
          }
        }
      }
    });
    nasOnline = true;
  } catch (err: any) {
    nasError = err?.message || "Không thể kết nối tới thư mục ANH_CM trên NAS.";
  }

  const referencedFolders = new Set<string>();
  const motoNasFolders = new Set<string>();
  const courses: TrainingCardCourseOption[] = [];

  for (const r of dbRes.recordset) {
    const maKhoa = String(r.MaKhoa || "").trim();
    const tenKhoa = String(r.TenKhoa || maKhoa);
    const candidates = getNasFolderCandidates(maKhoa);

    // Chức năng Tạo thẻ đào tạo chỉ dành cho học viên Ô tô — loại bỏ hoàn toàn khóa Mô tô (A1, A)
    if (isMotoCardCourseOrFolder(r.Hang, maKhoa, tenKhoa)) {
      for (const cand of candidates) {
        motoNasFolders.add(cand);
      }
      continue;
    }

    const matchedNasFolder = candidates.find((cand) => nasFoldersSet.has(cand));
    const hasNasFolder = Boolean(matchedNasFolder);
    const nasFolderCode = matchedNasFolder || extractBaseNasCourseCode(maKhoa);
    if (matchedNasFolder) {
      referencedFolders.add(matchedNasFolder);
    }
    courses.push({
      maKhoa,
      tenKhoa,
      nasFolderCode,
      hang: normalizeCardHang(r.Hang),
      trungTam: String(r.TrungTam || "Đại Phát"),
      tinhTrang: String(r.TinhTrang || ""),
      ngayKhaiGiang: String(r.NgayKhaiGiang || ""),
      hasNasFolder,
    });
  }

  // Ưu tiên đẩy các khóa có sẵn thư mục ảnh trên NAS lên đầu danh sách
  courses.sort((a, b) => {
    if (a.hasNasFolder !== b.hasNasFolder) return a.hasNasFolder ? -1 : 1;
    return b.maKhoa.localeCompare(a.maKhoa, "vi", { numeric: true });
  });

  const nonSystemFolders = Array.from(nasFoldersSet).filter(
    (name) =>
      !referencedFolders.has(name) &&
      !motoNasFolders.has(name) &&
      !isMotoCardCourseOrFolder("", name, "") &&
      !["BÁO CÁO 2", "GIAOVIEN", "KẾT XUẤT BC2", "KQSH", "XETAP"].includes(name.toUpperCase())
  );
  nonSystemFolders.sort((a, b) => b.localeCompare(a, "vi", { numeric: true }));

  return {
    courses,
    nasOnlyFolders: nonSystemFolders,
    nasOnline,
    nasError,
  };
}

export async function prepareCourseTrainingCards(params: {
  maKhoa: string;
  forceRefresh?: boolean;
  uploadedXmlText?: string;
}): Promise<PreparedCourseCardsResult> {
  const rawInput = String(params.maKhoa || "").trim();
  if (!rawInput) {
    throw new Error("Vui lòng chọn khóa học cần tạo thẻ.");
  }

  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  // Luôn ánh xạ về đúng Mã khóa (MaKhoa) chuẩn trong App_Khoa kể cả khi đầu vào truyền vào là Tên khóa (TenKhoa)
  const courseRes = await pool
    .request()
    .input("InputCode", sql.NVarChar(100), rawInput)
    .query(`
      SELECT TOP 1
        LTRIM(RTRIM(MaKhoa)) as MaKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(TenKhoa)), N''), LTRIM(RTRIM(MaKhoa))) as TenKhoa,
        ISNULL(LTRIM(RTRIM(Hang)), N'') as Hang,
        ISNULL(LTRIM(RTRIM(TrungTam)), N'Đại Phát') as TrungTam
      FROM App_Khoa
      WHERE LTRIM(RTRIM(MaKhoa)) = @InputCode
         OR LTRIM(RTRIM(TenKhoa)) = @InputCode
      ORDER BY
        CASE WHEN LTRIM(RTRIM(MaKhoa)) = @InputCode THEN 0 ELSE 1 END ASC,
        CASE WHEN LTRIM(RTRIM(MaKhoa)) LIKE N'79%' THEN 0 ELSE 1 END ASC,
        Id DESC
    `);

  const courseRow = courseRes.recordset[0];
  const maKhoa = courseRow ? String(courseRow.MaKhoa).trim() : rawInput;
  const tenKhoa = courseRow ? String(courseRow.TenKhoa) : maKhoa;
  const trungTam = courseRow ? String(courseRow.TrungTam || "Đại Phát") : "Đại Phát";
  const dbCourseHang = courseRow?.Hang ? normalizeCardHang(courseRow.Hang) : "";

  if (isMotoCardCourseOrFolder(courseRow?.Hang, maKhoa, tenKhoa)) {
    throw new Error(
      `Khóa '${tenKhoa}' thuộc hệ Mô tô (A1/A). Chức năng Tạo thẻ đào tạo chỉ áp dụng cho học viên Ô tô!`
    );
  }

  const dbStudentsRes = await pool
    .request()
    .input("MaKhoa", sql.NVarChar(100), maKhoa)
    .input("TenKhoa", sql.NVarChar(100), tenKhoa)
    .query(`
      SELECT
        LTRIM(RTRIM(MaDK)) as MaDK,
        LTRIM(RTRIM(HoTen)) as HoTen,
        ISNULL(LTRIM(RTRIM(CCCD)), N'') as CCCD,
        ISNULL(LTRIM(RTRIM(NgaySinh)), N'') as NgaySinh,
        ISNULL(LTRIM(RTRIM(HangDangKy)), N'') as HangDangKy
      FROM App_HocVien_V2
      WHERE (
        LTRIM(RTRIM(MaKhoa)) = @MaKhoa
        OR (@TenKhoa <> N'' AND LTRIM(RTRIM(MaKhoa)) = @TenKhoa)
      )
      AND UPPER(LTRIM(RTRIM(ISNULL(HangDangKy, N'')))) NOT LIKE N'A%'
      ORDER BY HoTen ASC
    `);
  const dbStudents = dbStudentsRes.recordset;

  const nasCandidates = getNasFolderCandidates(maKhoa);
  const baseCode = extractBaseNasCourseCode(maKhoa);
  const backupRoot = getBackupRootRemote();

  // Nếu người dùng bấm Làm mới từ NAS -> xóa cache .jpg cũ của khóa này
  if (params.forceRefresh) {
    for (const cand of nasCandidates) {
      const cacheDir = path.join(JPG_CACHE_ROOT, sanitizeCacheSegment(cand));
      if (fs.existsSync(cacheDir)) {
        fs.rmSync(cacheDir, { recursive: true, force: true });
      }
    }
  }

  let resolvedNasFolder = baseCode;
  let nasFolderFound = false;
  let xmlSourceFile: string | null = null;
  let xmlText = params.uploadedXmlText || "";

  // Map lưu thông tin file ảnh trên NAS theo stem (VD: "79106-20261106-000003")
  const nasPhotoFiles = new Map<
    string,
    { fileName: string; ext: string; remoteFile: string }
  >();

  await withPooledNasSftp(async (sftp) => {
    // 1. Dò thư mục ảnh trong GPLX_DATA/GPLX_ANH/CSDT/ANH_CM theo Mã khóa & các biến thể chuẩn hóa
    for (const cand of nasCandidates) {
      const candRemote = path.posix.join(backupRoot, ANH_CM_REL_DIR, cand);
      const kind = await sftp.exists(candRemote);
      if (kind === "d") {
        resolvedNasFolder = cand;
        nasFolderFound = true;
        const files = await sftp.list(candRemote);
        for (const f of files) {
          if (f.type !== "-") continue;
          const ext = path.posix.extname(f.name).toLowerCase();
          if (![".jp2", ".j2k", ".jpg", ".jpeg", ".png"].includes(ext)) continue;
          const stem = f.name.slice(0, -ext.length).trim();
          nasPhotoFiles.set(stem.toUpperCase(), {
            fileName: f.name,
            ext,
            remoteFile: path.posix.join(candRemote, f.name),
          });
        }
        break;
      }
    }

    // 2. Nếu chưa truyền XML thủ công -> tự động tìm file XML BC1/DKKH của khóa trên NAS
    if (!xmlText) {
      let bestMatch: { remotePath: string; relLabel: string; mtime: number } | null = null;
      const upperCode = resolvedNasFolder.toUpperCase();

      for (const relDir of BC1_XML_DIRS) {
        const fullDir = path.posix.join(backupRoot, relDir);
        const dirExists = await sftp.exists(fullDir);
        if (dirExists !== "d") continue;
        const items = await sftp.list(fullDir);
        for (const item of items) {
          if (item.type !== "-" || !item.name.toLowerCase().endsWith(".xml")) continue;
          const upName = item.name.toUpperCase();
          // Khớp chính xác mã khóa (tránh khớp nhầm tiền tố sang khóa khác)
          const idx = upName.indexOf(upperCode);
          if (idx === -1) continue;
          const nextChar = upName[idx + upperCode.length] || "";
          if (/[0-9A-Z]/.test(nextChar)) continue;

          const mtime = item.modifyTime || 0;
          if (!bestMatch || mtime >= bestMatch.mtime) {
            bestMatch = {
              remotePath: path.posix.join(fullDir, item.name),
              relLabel: `${relDir}/${item.name}`,
              mtime,
            };
          }
        }
        if (bestMatch) break;
      }

      if (bestMatch) {
        const rawBuf = await sftp.get(bestMatch.remotePath);
        const buf = Buffer.isBuffer(rawBuf) ? rawBuf : Buffer.from(rawBuf as any);
        xmlText = buf.toString("utf8");
        xmlSourceFile = bestMatch.relLabel;
      }
    }

    // 3. Giải mã trước toàn bộ ảnh .jp2 -> .jpg cho các ảnh chưa có trong cache
    const parsedFromXml = xmlText ? parseBc1XmlContent(xmlText) : null;

    // Lập danh sách công việc cần chuyển đổi sang .jpg
    const conversionQueue: Array<{
      photoKey: string;
      remoteFile?: string;
      embeddedBase64?: string;
    }> = [];

    if (parsedFromXml && parsedFromXml.students.length > 0) {
      for (const st of parsedFromXml.students) {
        const key = st.maDangKy.trim().toUpperCase();
        if (!key) continue;
        const cachedJpg = getCachedJpgPath(resolvedNasFolder, st.maDangKy);
        if (fs.existsSync(cachedJpg) && fs.statSync(cachedJpg).size > 200) {
          continue;
        }
        const nasFile = nasPhotoFiles.get(key);
        if (nasFile) {
          conversionQueue.push({
            photoKey: st.maDangKy,
            remoteFile: nasFile.remoteFile,
          });
        } else if (st.embeddedBase64) {
          conversionQueue.push({
            photoKey: st.maDangKy,
            embeddedBase64: st.embeddedBase64,
          });
        }
      }
    } else {
      // Nếu không có XML, vẫn chuyển đổi toàn bộ file .jp2 trong thư mục khóa sang .jpg
      for (const [stemKey, fInfo] of nasPhotoFiles.entries()) {
        const cachedJpg = getCachedJpgPath(resolvedNasFolder, stemKey);
        if (fs.existsSync(cachedJpg) && fs.statSync(cachedJpg).size > 200) {
          continue;
        }
        conversionQueue.push({
          photoKey: stemKey,
          remoteFile: fInfo.remoteFile,
        });
      }
    }

    // Thực thi chuyển đổi theo lô 5 ảnh song song trên cùng phiên SFTP
    let convertedNewCount = 0;
    const BATCH_SIZE = 5;
    for (let i = 0; i < conversionQueue.length; i += BATCH_SIZE) {
      const batch = conversionQueue.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (job) => {
          try {
            let srcBuf: Buffer | null = null;
            if (job.remoteFile) {
              const dl = await sftp.get(job.remoteFile);
              srcBuf = Buffer.isBuffer(dl) ? dl : Buffer.from(dl as any);
            } else if (job.embeddedBase64) {
              srcBuf = Buffer.from(job.embeddedBase64, "base64");
            }
            if (!srcBuf) return;

            const jpgBuf = await convertImageBufferToJpg(srcBuf);
            const targetPath = getCachedJpgPath(resolvedNasFolder, job.photoKey);
            fs.writeFileSync(targetPath, jpgBuf);
            convertedNewCount++;
          } catch (convErr) {
            console.warn(
              `[TrainingCards] Lỗi chuyển đổi .jp2 -> .jpg cho ${job.photoKey}:`,
              convErr
            );
          }
        })
      );
    }

    (params as any).__convertedNewCount = convertedNewCount;
  });

  const convertedNewCount: number = (params as any).__convertedNewCount || 0;

  // 4. Tổng hợp danh sách học viên để tạo thẻ (chỉ nhận học viên Ô tô, chặn XML Mô tô)
  const parsedXml = xmlText ? parseBc1XmlContent(xmlText) : null;
  if (parsedXml && isMotoCardHang(parsedXml.courseHang)) {
    throw new Error(
      "Tệp XML Báo cáo 1 thuộc khóa Mô tô (A1/A). Chức năng Tạo thẻ đào tạo chỉ áp dụng cho học viên Ô tô!"
    );
  }

  let effectiveHang = dbCourseHang || parsedXml?.courseHang || "";
  if (!effectiveHang) {
    const suffixMatch = maKhoa.match(/[-_](B01|B1|B2|B|C1|C)$/i);
    if (suffixMatch) effectiveHang = normalizeCardHang(suffixMatch[1]);
    else if (/B01/i.test(maKhoa)) effectiveHang = "B01";
    else if (/C1/i.test(maKhoa)) effectiveHang = "C1";
    else effectiveHang = "B";
  }

  const usedPhotoStems = new Set<string>();
  const finalStudents: TrainingCardStudentItem[] = [];

  if (parsedXml && parsedXml.students.length > 0) {
    let xmlStudents = parsedXml.students.filter((st) => !isMotoCardHang(st.hang));

    // Với khóa Mô tô tách hạng (_A1 / -A1 / -A trên cùng mã 79162K26...), lọc theo danh sách HV thuộc khóa trong DB (nếu có)
    const isSplitCourse = maKhoa !== baseCode && dbStudents.length > 0;
    if (isSplitCourse) {
      const dbCccds = new Set(
        dbStudents.map((s: any) => String(s.CCCD || "").trim()).filter(Boolean)
      );
      const dbNames = new Set(
        dbStudents.map((s: any) => normalizePersonKey(s.HoTen)).filter(Boolean)
      );
      const filtered = xmlStudents.filter(
        (st) =>
          (st.cccd && dbCccds.has(st.cccd)) ||
          dbNames.has(normalizePersonKey(st.hoTen)) ||
          st.hang === effectiveHang
      );
      if (filtered.length > 0) {
        xmlStudents = filtered;
      }
    }

    xmlStudents.forEach((st, idx) => {
      const stemUpper = st.maDangKy.trim().toUpperCase();
      usedPhotoStems.add(stemUpper);
      const nasFile = nasPhotoFiles.get(stemUpper);
      const cachedPath = getCachedJpgPath(resolvedNasFolder, st.maDangKy || stemUpper);
      const hasConvertedJpg = fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 200;

      const photoKeyParam = st.maDangKy || stemUpper;
      finalStudents.push({
        stt: idx + 1,
        maDangKy: st.maDangKy,
        hoTen: st.hoTen,
        cccd: st.cccd,
        ngaySinh: st.ngaySinh,
        hang: dbCourseHang || st.hang || effectiveHang,
        hasPhoto: hasConvertedJpg,
        photoUrl: hasConvertedJpg
          ? `/api/training-cards/photo?folder=${encodeURIComponent(
            resolvedNasFolder
          )}&key=${encodeURIComponent(photoKeyParam)}`
          : null,
        sourceExt: nasFile?.ext || (st.embeddedBase64 ? ".xml-jp2" : ""),
      });
    });
  } else if (dbStudents.length > 0) {
    // Khóa chưa có file XML BC1 trên NAS -> hiển thị danh sách học viên từ DB và thử khớp theo MaDK / CCCD
    dbStudents.forEach((s: any, idx: number) => {
      const candKeys = [
        String(s.MaDK || "").trim(),
        String(s.CCCD || "").trim(),
      ].filter(Boolean);

      let matchedStem = "";
      let matchedExt = "";
      for (const ck of candKeys) {
        const up = ck.toUpperCase();
        const found = nasPhotoFiles.get(up);
        if (found) {
          matchedStem = up;
          matchedExt = found.ext;
          usedPhotoStems.add(up);
          break;
        }
      }

      const customCached = getCachedJpgPath(resolvedNasFolder, matchedStem || s.MaDK);
      const hasPhoto = Boolean(fs.existsSync(customCached) && fs.statSync(customCached).size > 200);
      const keyForUrl = matchedStem || String(s.MaDK || "").trim();

      finalStudents.push({
        stt: idx + 1,
        maDangKy: String(s.MaDK || ""),
        hoTen: String(s.HoTen || "").trim().toUpperCase(),
        cccd: String(s.CCCD || ""),
        ngaySinh: String(s.NgaySinh || ""),
        hang: normalizeCardHang(s.HangDangKy || effectiveHang),
        hasPhoto,
        photoUrl: hasPhoto
          ? `/api/training-cards/photo?folder=${encodeURIComponent(
            resolvedNasFolder
          )}&key=${encodeURIComponent(keyForUrl)}`
          : null,
        sourceExt: matchedExt,
      });
    });
  } else if (nasPhotoFiles.size > 0) {
    // Chọn trực tiếp 1 thư mục cũ trên NAS chưa có cả DB lẫn XML -> liệt kê toàn bộ ảnh .jpg đã chuyển đổi
    let idx = 1;
    for (const [stemUpper, fInfo] of nasPhotoFiles.entries()) {
      usedPhotoStems.add(stemUpper);
      const cachedPath = getCachedJpgPath(resolvedNasFolder, stemUpper);
      const hasPhoto = fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 200;
      finalStudents.push({
        stt: idx++,
        maDangKy: fInfo.fileName.slice(0, -fInfo.ext.length),
        hoTen: fInfo.fileName.slice(0, -fInfo.ext.length),
        cccd: "",
        ngaySinh: "",
        hang: effectiveHang,
        hasPhoto,
        photoUrl: hasPhoto
          ? `/api/training-cards/photo?folder=${encodeURIComponent(
            resolvedNasFolder
          )}&key=${encodeURIComponent(stemUpper)}`
          : null,
        sourceExt: fInfo.ext,
      });
    }
  }

  const unmatchedPhotoFiles: string[] = [];
  for (const [stem, info] of nasPhotoFiles.entries()) {
    if (!usedPhotoStems.has(stem)) {
      unmatchedPhotoFiles.push(info.fileName);
    }
  }

  const matchedPhotoCount = finalStudents.filter((s) => s.hasPhoto).length;

  let warning: string | undefined;
  if (!nasFolderFound && !xmlSourceFile) {
    if (/^(DK|TT)\d+/i.test(maKhoa)) {
      warning = `Khóa ${tenKhoa} đang dùng mã nội bộ '${maKhoa}' (đang tuyển sinh / chưa kết xuất mã Sở 79106K... lên NAS ANH_CM). Bạn vẫn có thể in trước danh sách ${finalStudents.length} học viên từ CSDL hoặc nạp XML BC1 khi đã kết xuất.`;
    } else {
      warning = `Chưa tìm thấy thư mục ảnh theo mã khóa '${resolvedNasFolder}' trong GPLX_DATA/GPLX_ANH/CSDT/ANH_CM trên NAS. Bạn có thể tải ảnh .jpg bổ sung hoặc tải file XML Báo cáo 1 của khóa lên.`;
    }
  } else if (nasFolderFound && !xmlSourceFile && matchedPhotoCount === 0 && nasPhotoFiles.size > 0) {
    warning = `Đã tìm thấy ${nasPhotoFiles.size} ảnh .jp2 trong thư mục '${resolvedNasFolder}' trên NAS và đã đổi sang .jpg, nhưng chưa thấy file XML Báo cáo 1 để ghép Mã ĐK FPT sang Họ tên học viên. Bạn hãy bấm 'Nạp XML BC1' để khớp tự động 100%!`;
  }

  const isTienThanh = trungTam.toLowerCase().includes("tiến thành");
  const defaultHeaderLine1 = "SỞ XÂY DỰNG TP. HỒ CHÍ MINH";
  const defaultHeaderLine2 = isTienThanh
    ? "TRUNG TÂM GIÁO DỤC NGHỀ NGHIỆP TIẾN THÀNH"
    : "TRUNG TÂM GIÁO DỤC NGHỀ NGHIỆP ĐẠI PHÁT";

  return {
    maKhoa,
    tenKhoa,
    nasFolderCode: resolvedNasFolder,
    nasFolderPath: `${ANH_CM_REL_DIR}/${resolvedNasFolder}`,
    trungTam,
    defaultHeaderLine1,
    defaultHeaderLine2,
    hang: effectiveHang,
    xmlSourceFile,
    nasFolderFound,
    totalStudents: finalStudents.length,
    matchedPhotoCount,
    convertedNewCount,
    students: finalStudents,
    unmatchedPhotoFiles,
    warning,
  };
}

export async function saveManualStudentJpg(
  folderCode: string,
  studentKey: string,
  fileBuffer: Buffer
): Promise<string> {
  const jpgBuf = await convertImageBufferToJpg(fileBuffer);
  const target = getCachedJpgPath(folderCode, studentKey);
  fs.writeFileSync(target, jpgBuf);
  return `/api/training-cards/photo?folder=${encodeURIComponent(
    folderCode
  )}&key=${encodeURIComponent(studentKey)}&v=${Date.now()}`;
}

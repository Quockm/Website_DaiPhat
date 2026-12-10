import fs from "fs";
import os from "os";
import path from "path";
import SftpClient from "ssh2-sftp-client";

export interface NasConfig {
  enabled: boolean;
  host: string;
  port: number;
  username: string;
  privateKeyPath: string;
  password: string;
  baseDir: string;
}

export interface StoredFileEntry {
  id: string;
  name: string;
  webViewLink: string;
  createdTime: string;
  size?: number;
}

const LOCAL_UPLOADS_ROOT = path.join(process.cwd(), "public", "uploads");
const PENDING_SYNC_FILE = path.join(LOCAL_UPLOADS_ROOT, ".pending_nas_sync.json");
const NAS_LIST_CACHE_TTL_MS = 15_000;
const nasFolderListCache = new Map<
  string,
  {
    expiresAt: number;
    items: Array<{ name: string; modifyTime: number; size: number }>;
  }
>();

function invalidateNasListCache(relativeFolderOrFile: string) {
  const clean = sanitizeRelativePath(relativeFolderOrFile);
  nasFolderListCache.delete(clean);
  const parent = path.posix.dirname(clean);
  if (parent && parent !== ".") {
    nasFolderListCache.delete(parent);
  }
}

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xlsm": "application/vnd.ms-excel.sheet.macroEnabled.12",
  ".csv": "text/csv; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
};

const ALLOWED_UPLOAD_EXTENSIONS = new Set(Object.keys(MIME_BY_EXT));
const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

export function validateSafeUploadFile(file: File): void {
  if (!file || typeof file.name !== "string") {
    throw new Error("Tệp tải lên không hợp lệ.");
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new Error("Dung lượng tệp vượt quá giới hạn cho phép (50MB).");
  }
  const ext = path.extname(file.name).toLowerCase();
  if (!ext || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    throw new Error(
      `Định dạng tệp '${ext || "không xác định"}' không được phép tải lên. Chỉ chấp nhận ảnh (JPG, PNG, WEBP, GIF), PDF, Word, Excel (.xls/.xlsx/.xlsm/.csv), XML, ZIP, TXT.`
    );
  }
}

export function getMimeTypeFromFileName(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  return MIME_BY_EXT[ext] || "application/octet-stream";
}

function expandHomeDir(filePath: string): string {
  if (!filePath) return "";
  if (filePath.startsWith("~/") || filePath.startsWith("~\\")) {
    const home = process.env.HOME || process.env.USERPROFILE || "";
    if (!home) return filePath;
    return [home.replace(/[\\/]+$/, ""), filePath.slice(2).replace(/^[\\/]+/, "")].join(path.sep);
  }
  return filePath;
}

export function getNasConfig(): NasConfig {
  const host = (process.env.NAS_SFTP_HOST || "").trim();
  const port = parseInt((process.env.NAS_SFTP_PORT || "22888").trim(), 10) || 22888;
  const username = (process.env.NAS_SFTP_USER || "admindp").trim();
  const configuredKeyRaw = (
    process.env.NAS_SFTP_PRIVATE_KEY_PATH ||
    process.env.NAS_SSH_PRIVATE_KEY_PATH ||
    "~/.ssh/id_ed25519"
  ).trim();
  const dedicatedNasKey = expandHomeDir("~/.ssh/id_ed25519_nas");
  const privateKeyPath =
    configuredKeyRaw === "~/.ssh/id_ed25519" && fs.existsSync(dedicatedNasKey)
      ? dedicatedNasKey
      : expandHomeDir(configuredKeyRaw);
  const password = process.env.NAS_SFTP_PASSWORD || "";
  const rawBaseDir = (process.env.NAS_SFTP_BASE_DIR || "/Web_DaoTao_Files").trim();
  const baseDir = ("/" + rawBaseDir.replace(/\\/g, "/")).replace(/\/+/g, "/").replace(/\/$/, "") || "/Web_DaoTao_Files";
  const enabledFlag = (process.env.NAS_STORAGE_ENABLED || "true").trim().toLowerCase();

  return {
    enabled: Boolean(host) && enabledFlag !== "false" && enabledFlag !== "0",
    host,
    port,
    username,
    privateKeyPath,
    password,
    baseDir,
  };
}

export function sanitizeRelativePath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, "/").replace(/\0/g, "");
  const parts = normalized
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => Boolean(segment) && segment !== ".");

  for (const part of parts) {
    if (part === "..") {
      throw new Error("Invalid storage path traversal");
    }
  }

  return parts.join("/");
}

export function buildFileUrl(relativePath: string): string {
  const clean = sanitizeRelativePath(relativePath);
  const encodedSegments = clean.split("/").map((seg) => encodeURIComponent(seg));
  return `/api/files/${encodedSegments.join("/")}`;
}

export function extractRelativePathFromUrl(fileIdOrUrl: string): string | null {
  const trimmed = (fileIdOrUrl || "").trim();
  if (!trimmed) return null;

  let pathname = trimmed;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.includes("drive.google.com")) return null;
      pathname = parsed.pathname;
    } catch {
      return null;
    }
  }

  if (pathname.startsWith("/api/files/")) {
    const rest = pathname.slice("/api/files/".length);
    const decoded = rest
      .split("/")
      .map((seg) => decodeURIComponent(seg))
      .join("/");
    return sanitizeRelativePath(decoded);
  }

  if (pathname.startsWith("/uploads/")) {
    const rest = pathname.slice("/uploads/".length);
    const decoded = rest
      .split("/")
      .map((seg) => decodeURIComponent(seg))
      .join("/");
    return sanitizeRelativePath(decoded);
  }

  return null;
}

async function withNasClient<T>(
  fn: (sftp: SftpClient, config: NasConfig) => Promise<T>
): Promise<T> {
  const config = getNasConfig();
  if (!config.enabled) {
    throw new Error("NAS SFTP chưa được cấu hình (thiếu NAS_SFTP_HOST trong .env)");
  }

  const sftp = new SftpClient();
  const connectOptions: SftpClient.ConnectOptions = {
    host: config.host,
    port: config.port,
    username: config.username,
    readyTimeout: 10000,
    retries: 1,
    retry_minTimeout: 1000,
  };

  if (config.privateKeyPath && fs.existsSync(config.privateKeyPath)) {
    connectOptions.privateKey = fs.readFileSync(config.privateKeyPath);
  }
  if (config.password) {
    connectOptions.password = config.password;
  }

  if (!connectOptions.privateKey && !connectOptions.password) {
    throw new Error(
      `Không tìm thấy SSH Private Key tại '${config.privateKeyPath}' và chưa cấu hình NAS_SFTP_PASSWORD.`
    );
  }

  try {
    await sftp.connect(connectOptions);
    return await fn(sftp, config);
  } finally {
    await sftp.end().catch(() => { });
  }
}

function readPendingSyncList(): string[] {
  try {
    if (!fs.existsSync(PENDING_SYNC_FILE)) return [];
    const raw = fs.readFileSync(PENDING_SYNC_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writePendingSyncList(items: string[]): void {
  try {
    fs.mkdirSync(LOCAL_UPLOADS_ROOT, { recursive: true });
    const unique = Array.from(new Set(items));
    fs.writeFileSync(PENDING_SYNC_FILE, JSON.stringify(unique, null, 2), "utf8");
  } catch (err) {
    console.error("[NAS Storage] Không thể ghi danh sách chờ đồng bộ:", err);
  }
}

function enqueuePendingSync(relativePath: string): void {
  const list = readPendingSyncList();
  if (!list.includes(relativePath)) {
    list.push(relativePath);
    writePendingSyncList(list);
  }
}

function dequeuePendingSync(relativePath: string): void {
  const list = readPendingSyncList();
  if (list.includes(relativePath)) {
    writePendingSyncList(list.filter((item) => item !== relativePath));
  }
}

export async function syncPendingFilesToNas(): Promise<{
  synced: number;
  failed: number;
  remaining: number;
}> {
  const config = getNasConfig();
  const pending = readPendingSyncList();
  if (!config.enabled || pending.length === 0) {
    return { synced: 0, failed: 0, remaining: pending.length };
  }

  let synced = 0;
  let failed = 0;
  const stillPending: string[] = [];

  try {
    await withNasClient(async (sftp, cfg) => {
      for (const rel of pending) {
        try {
          const cleanRel = sanitizeRelativePath(rel);
          const localPath = path.join(LOCAL_UPLOADS_ROOT, ...cleanRel.split("/"));
          if (!fs.existsSync(localPath)) {
            continue; // File đã bị xóa ở local -> bỏ qua khỏi hàng đợi
          }
          const remoteFullPath = `${cfg.baseDir}/${cleanRel}`;
          const remoteDir = path.posix.dirname(remoteFullPath);
          await sftp.mkdir(remoteDir, true);
          await sftp.put(localPath, remoteFullPath);
          synced++;
        } catch (err) {
          console.error(`[NAS Storage] Đồng bộ bù thất bại cho ${rel}:`, err);
          failed++;
          stillPending.push(rel);
        }
      }
    });
    writePendingSyncList(stillPending);
  } catch (err) {
    console.error("[NAS Storage] Không thể kết nối NAS khi đồng bộ bù:", err);
    return { synced: 0, failed: pending.length, remaining: pending.length };
  }

  return { synced, failed, remaining: stillPending.length };
}

export async function testNasConnection(): Promise<{
  ok: boolean;
  host: string;
  port: number;
  username: string;
  baseDir: string;
  authMode: "ssh_key" | "password" | "none";
  pendingCount: number;
  message: string;
}> {
  const config = getNasConfig();
  const pendingCount = readPendingSyncList().length;
  const hasKey = Boolean(config.privateKeyPath && fs.existsSync(config.privateKeyPath));
  const authMode = hasKey ? "ssh_key" : config.password ? "password" : "none";

  if (!config.enabled) {
    return {
      ok: false,
      host: config.host,
      port: config.port,
      username: config.username,
      baseDir: config.baseDir,
      authMode,
      pendingCount,
      message: "Chưa bật cấu hình NAS_SFTP_HOST trong .env (hệ thống đang lưu cục bộ tại public/uploads).",
    };
  }

  try {
    await withNasClient(async (sftp, cfg) => {
      const exists = await sftp.exists(cfg.baseDir);
      if (!exists) {
        throw new Error(
          `Kết nối SFTP thành công nhưng thư mục '${cfg.baseDir}' chưa tồn tại hoặc user '${cfg.username}' chưa được cấp quyền Read/Write.`
        );
      }
      await sftp.list(cfg.baseDir);
    });

    return {
      ok: true,
      host: config.host,
      port: config.port,
      username: config.username,
      baseDir: config.baseDir,
      authMode,
      pendingCount,
      message: `Kết nối Synology NAS (${config.host}:${config.port}) với user '${config.username}' vào '${config.baseDir}' thành công!`,
    };
  } catch (err: any) {
    return {
      ok: false,
      host: config.host,
      port: config.port,
      username: config.username,
      baseDir: config.baseDir,
      authMode,
      pendingCount,
      message: err?.message || "Lỗi kết nối SFTP tới NAS.",
    };
  }
}

export async function uploadFile(
  file: File,
  folderPath: string,
  fileNamePrefix: string,
  options?: {
    exactFileName?: string;
    preserveOriginalName?: boolean;
  }
): Promise<{
  url: string;
  thumbnailUrl: string;
  isLocal: boolean;
  syncedToNas: boolean;
  fileName: string;
  relativePath: string;
}> {
  validateSafeUploadFile(file);
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const safeOriginalName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
  const unicodeOriginalName = file.name
    .replace(/[\\/:*?"<>|\0]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  let finalFileName: string;

  if (options?.exactFileName) {
    finalFileName = options.exactFileName.replace(/[^a-zA-Z0-9.\-_]/g, "_");
  } else if (options?.preserveOriginalName) {
    finalFileName = `${Date.now()}__${unicodeOriginalName || safeOriginalName}`;
  } else {
    const cleanPrefix = fileNamePrefix.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    finalFileName = `${cleanPrefix}_${Date.now()}_${safeOriginalName}`;
  }

  const cleanFolder = sanitizeRelativePath(folderPath);
  const relativePath = sanitizeRelativePath(`${cleanFolder}/${finalFileName}`);

  // 1. Lưu ngay vào ổ đĩa đệm trên VPS (public/uploads) để truy xuất tức thời & chống mất file
  const localFilePath = path.join(LOCAL_UPLOADS_ROOT, ...relativePath.split("/"));
  fs.mkdirSync(path.dirname(localFilePath), { recursive: true });
  fs.writeFileSync(localFilePath, buffer);

  // 2. Đẩy lên Synology NAS qua SFTP (cổng 22888, user admindp)
  let syncedToNas = false;
  const config = getNasConfig();

  if (config.enabled) {
    try {
      await withNasClient(async (sftp, cfg) => {
        const remoteFullPath = `${cfg.baseDir}/${relativePath}`;
        const remoteDir = path.posix.dirname(remoteFullPath);
        await sftp.mkdir(remoteDir, true);
        await sftp.put(buffer, remoteFullPath);
      });
      syncedToNas = true;
      dequeuePendingSync(relativePath);

      // Nếu trước đó có file tồn đọng do đứt mạng văn phòng, tranh thủ đồng bộ bù ngầm
      if (readPendingSyncList().length > 0) {
        syncPendingFilesToNas().catch(() => { });
      }
    } catch (err: any) {
      console.warn(
        `[NAS Storage] Tạm lưu cục bộ '${relativePath}', sẽ đồng bộ bù lên NAS sau. Lý do: ${err?.message || err}`
      );
      enqueuePendingSync(relativePath);
    }
  }

  const fileUrl = buildFileUrl(relativePath);
  invalidateNasListCache(cleanFolder);
  return {
    url: fileUrl,
    thumbnailUrl: fileUrl,
    isLocal: !syncedToNas,
    syncedToNas,
    fileName: finalFileName,
    relativePath,
  };
}

export async function readStorageFile(relativePath: string): Promise<{
  buffer: Buffer;
  mimeType: string;
  fileName: string;
} | null> {
  const cleanRel = sanitizeRelativePath(relativePath);
  const localFilePath = path.join(LOCAL_UPLOADS_ROOT, ...cleanRel.split("/"));
  const fileName = path.posix.basename(cleanRel);
  const mimeType = getMimeTypeFromFileName(fileName);

  // 1. Ưu tiên đọc từ cache cục bộ trên VPS (< 1ms)
  if (fs.existsSync(localFilePath) && fs.statSync(localFilePath).isFile()) {
    return {
      buffer: fs.readFileSync(localFilePath),
      mimeType,
      fileName,
    };
  }

  // 2. Nếu VPS chưa có file (ví dụ mới chuyển VPS hoặc file được chép thẳng vào NAS), kéo từ NAS SFTP về
  const config = getNasConfig();
  if (!config.enabled) {
    return null;
  }

  try {
    const buffer = await withNasClient(async (sftp, cfg) => {
      const remoteFullPath = `${cfg.baseDir}/${cleanRel}`;
      const exists = await sftp.exists(remoteFullPath);
      if (!exists) return null;
      const downloaded = await sftp.get(remoteFullPath);
      return Buffer.isBuffer(downloaded) ? downloaded : Buffer.from(downloaded as any);
    });

    if (!buffer) return null;

    // Lưu lại vào cache trên VPS cho các lần xem tiếp theo
    try {
      fs.mkdirSync(path.dirname(localFilePath), { recursive: true });
      fs.writeFileSync(localFilePath, buffer);
    } catch { }

    return { buffer, mimeType, fileName };
  } catch (err) {
    console.error(`[NAS Storage] Lỗi đọc file '${cleanRel}' từ NAS:`, err);
    return null;
  }
}

export async function listStorageFiles(
  folderPath: string,
  options?: { stripTimestampPrefix?: boolean }
): Promise<StoredFileEntry[]> {
  const cleanFolder = sanitizeRelativePath(folderPath);
  const merged = new Map<string, StoredFileEntry>();

  const formatDisplayName = (rawFileName: string) => {
    if (options?.stripTimestampPrefix) {
      const match = rawFileName.match(/^\d{10,15}__(.+)$/);
      if (match) return match[1];
    }
    return rawFileName;
  };

  // 1. Đọc từ thư mục đệm trên VPS trước
  const localDirPath = path.join(LOCAL_UPLOADS_ROOT, ...cleanFolder.split("/"));
  if (fs.existsSync(localDirPath) && fs.statSync(localDirPath).isDirectory()) {
    for (const entry of fs.readdirSync(localDirPath, { withFileTypes: true })) {
      if (!entry.isFile() || entry.name.startsWith(".")) continue;
      const fullPath = path.join(localDirPath, entry.name);
      const stat = fs.statSync(fullPath);
      const rel = `${cleanFolder}/${entry.name}`;
      const url = buildFileUrl(rel);
      merged.set(entry.name, {
        id: url,
        name: formatDisplayName(entry.name),
        webViewLink: url,
        createdTime: stat.mtime.toISOString(),
        size: stat.size,
      });
    }
  }

  // 2. Gộp thêm danh sách từ Synology NAS (nếu NAS đang kết nối)
  const config = getNasConfig();
  if (config.enabled) {
    try {
      const now = Date.now();
      const cached = nasFolderListCache.get(cleanFolder);
      let nasItems: Array<{ name: string; modifyTime: number; size: number }>;

      if (cached && cached.expiresAt > now) {
        nasItems = cached.items;
      } else {
        nasItems = await withNasClient(async (sftp, cfg) => {
          const remoteDir = `${cfg.baseDir}/${cleanFolder}`;
          const exists = await sftp.exists(remoteDir);
          if (!exists) return [];
          const items = await sftp.list(remoteDir);
          return items
            .filter((item) => item.type === "-" && !item.name.startsWith("."))
            .map((item) => ({
              name: item.name,
              modifyTime: item.modifyTime || Date.now(),
              size: item.size,
            }));
        });
        nasFolderListCache.set(cleanFolder, {
          expiresAt: now + NAS_LIST_CACHE_TTL_MS,
          items: nasItems,
        });
      }

      for (const item of nasItems) {
        if (!merged.has(item.name)) {
          const rel = `${cleanFolder}/${item.name}`;
          const url = buildFileUrl(rel);
          merged.set(item.name, {
            id: url,
            name: formatDisplayName(item.name),
            webViewLink: url,
            createdTime: new Date(item.modifyTime || Date.now()).toISOString(),
            size: item.size,
          });
        }
      }
    } catch (err) {
      console.warn(`[NAS Storage] Đọc danh sách từ cache cục bộ do NAS tạm ngắt kết nối (${cleanFolder}):`, err);
    }
  }

  return Array.from(merged.values()).sort(
    (a, b) => new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime()
  );
}

export async function uploadBuffer(
  buffer: Buffer,
  folderPath: string,
  exactFileName: string
): Promise<{
  url: string;
  isLocal: boolean;
  syncedToNas: boolean;
  fileName: string;
  relativePath: string;
}> {
  const finalFileName = exactFileName.replace(/[^a-zA-Z0-9.\-_]/g, "_");
  const cleanFolder = sanitizeRelativePath(folderPath);
  const relativePath = sanitizeRelativePath(`${cleanFolder}/${finalFileName}`);

  const localFilePath = path.join(LOCAL_UPLOADS_ROOT, ...relativePath.split("/"));
  fs.mkdirSync(path.dirname(localFilePath), { recursive: true });
  fs.writeFileSync(localFilePath, buffer);

  let syncedToNas = false;
  const config = getNasConfig();

  if (config.enabled) {
    try {
      await withNasClient(async (sftp, cfg) => {
        const remoteFullPath = `${cfg.baseDir}/${relativePath}`;
        const remoteDir = path.posix.dirname(remoteFullPath);
        await sftp.mkdir(remoteDir, true);
        await sftp.put(buffer, remoteFullPath);
      });
      syncedToNas = true;
      dequeuePendingSync(relativePath);

      if (readPendingSyncList().length > 0) {
        syncPendingFilesToNas().catch(() => { });
      }
    } catch (err: any) {
      console.warn(
        `[NAS Storage] Tạm lưu cục bộ '${relativePath}', sẽ đồng bộ bù lên NAS sau. Lý do: ${err?.message || err}`
      );
      enqueuePendingSync(relativePath);
    }
  }

  const fileUrl = buildFileUrl(relativePath);
  invalidateNasListCache(cleanFolder);
  return {
    url: fileUrl,
    isLocal: !syncedToNas,
    syncedToNas,
    fileName: finalFileName,
    relativePath,
  };
}

export async function deleteStorageFile(fileIdOrUrl: string): Promise<void> {
  const rel = extractRelativePathFromUrl(fileIdOrUrl);
  if (!rel) {
    return;
  }

  // 1. Xóa khỏi cache trên VPS
  invalidateNasListCache(rel);
  const localFilePath = path.join(LOCAL_UPLOADS_ROOT, ...rel.split("/"));
  if (fs.existsSync(localFilePath)) {
    fs.unlinkSync(localFilePath);
  }
  dequeuePendingSync(rel);

  // 2. Xóa trên Synology NAS
  const config = getNasConfig();
  if (config.enabled) {
    try {
      await withNasClient(async (sftp, cfg) => {
        const remoteFullPath = `${cfg.baseDir}/${rel}`;
        const exists = await sftp.exists(remoteFullPath);
        if (exists) {
          await sftp.delete(remoteFullPath);
        }
      });
    } catch (err) {
      console.warn(`[NAS Storage] Đã xóa cục bộ nhưng chưa xóa được trên NAS (${rel}):`, err);
    }
  }
}

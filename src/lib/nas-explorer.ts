import fs from "fs";
import os from "os";
import path from "path";
import SftpClient from "ssh2-sftp-client";
import { getNasConfig, type NasConfig } from "@/lib/storage";

export type NasRootId = "backup" | "web";

export type NasFileCategory =
  | "folder"
  | "excel"
  | "xml"
  | "pdf"
  | "word"
  | "image"
  | "archive"
  | "text"
  | "other";

export interface NasRootInfo {
  id: NasRootId;
  label: string;
  shortLabel: string;
  description: string;
  remotePath: string;
  protectedByDefault: boolean;
}

export interface NasEntryItem {
  name: string;
  relativePath: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
  modifiedDisplay: string;
  extension: string;
  category: NasFileCategory;
  mimeType: string;
}

const HIDDEN_SYSTEM_NAMES = new Set([
  "@eadir",
  "#snapshot",
  "#recycle",
  ".synologyworkingdirectory",
  ".ds_store",
  "thumbs.db",
  ".pending_nas_sync.json",
]);

const EXT_MIME_MAP: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".csv": "text/csv; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".log": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".config": "text/plain; charset=utf-8",
  ".ini": "text/plain; charset=utf-8",
  ".sql": "text/plain; charset=utf-8",
  ".zip": "application/zip",
  ".rar": "application/vnd.rar",
  ".7z": "application/x-7z-compressed",
  ".mp4": "video/mp4",
};

const viCollator = new Intl.Collator("vi", {
  numeric: true,
  sensitivity: "base",
});

function normalizeRemoteRoot(raw: string, fallback: string): string {
  const cleaned = ("/" + (raw || fallback).trim().replace(/\\/g, "/"))
    .replace(/\/+/g, "/")
    .replace(/\/$/, "");
  return cleaned || fallback;
}

export function getNasRoots(): NasRootInfo[] {
  const cfg = getNasConfig();
  const backupDir = normalizeRemoteRoot(
    process.env.NAS_BACKUP_DIR || "/Backup_Server_D",
    "/Backup_Server_D"
  );
  const webDir = normalizeRemoteRoot(cfg.baseDir || "/Web_DaoTao_Files", "/Web_DaoTao_Files");

  return [
    {
      id: "backup",
      label: "Backup Server D",
      shortLabel: "Backup_Server_D",
      description:
        "Thư mục sao lưu từ Server D (Hồ sơ, Kết xuất BC1/BC2, Hợp đồng, Giáo án, FPT...)",
      remotePath: backupDir,
      protectedByDefault: true,
    },
    {
      id: "web",
      label: "Kho tệp Web Đào tạo",
      shortLabel: "Web_DaoTao_Files",
      description:
        "Kho tệp đính kèm hệ thống Web Đào tạo (Hồ sơ GV, Học viên, Phương tiện, Quyết định, Công văn)",
      remotePath: webDir,
      protectedByDefault: false,
    },
  ];
}

export function getNasRootById(rawRootId?: string | null): NasRootInfo {
  const roots = getNasRoots();
  const id = (rawRootId || "backup").trim().toLowerCase();
  const found = roots.find((r) => r.id === id);
  if (!found) {
    throw new Error("Phân vùng ổ NAS không hợp lệ.");
  }
  return found;
}

export function sanitizeNasSubPath(rawSubPath?: string | null): string {
  if (!rawSubPath) return "";
  const normalized = String(rawSubPath).replace(/\\/g, "/").replace(/\0/g, "");
  const segments = normalized.split("/").filter((seg) => seg.length > 0);

  for (const seg of segments) {
    if (seg === "." || seg === "..") {
      throw new Error("Đường dẫn truy cập không hợp lệ.");
    }
    if (HIDDEN_SYSTEM_NAMES.has(seg.trim().toLowerCase())) {
      throw new Error("Không được phép truy cập thư mục hệ thống ẩn của NAS.");
    }
  }

  return segments.join("/");
}

export function resolveNasTarget(
  rawRootId?: string | null,
  rawSubPath?: string | null
): {
  root: NasRootInfo;
  subPath: string;
  remotePath: string;
} {
  const root = getNasRootById(rawRootId);
  const subPath = sanitizeNasSubPath(rawSubPath);
  const remotePath = subPath
    ? path.posix.join(root.remotePath, ...subPath.split("/"))
    : root.remotePath;

  if (remotePath !== root.remotePath && !remotePath.startsWith(root.remotePath + "/")) {
    throw new Error("Đường dẫn vượt khỏi phạm vi phân vùng NAS được cấp phép.");
  }

  return { root, subPath, remotePath };
}

export function sanitizeSafeEntryName(rawName: string): string {
  const cleaned = String(rawName || "")
    .replace(/[\\/:*?"<>|\0]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new Error("Tên tệp hoặc thư mục không hợp lệ.");
  }
  if (HIDDEN_SYSTEM_NAMES.has(cleaned.toLowerCase())) {
    throw new Error("Tên tệp hoặc thư mục trùng với tên hệ thống bị cấm.");
  }
  return cleaned;
}

export function classifyFileCategory(fileName: string, isDirectory: boolean): {
  extension: string;
  category: NasFileCategory;
  mimeType: string;
} {
  if (isDirectory) {
    return {
      extension: "",
      category: "folder",
      mimeType: "inode/directory",
    };
  }

  const ext = path.posix.extname(fileName).toLowerCase();
  const mimeType = EXT_MIME_MAP[ext] || "application/octet-stream";

  if ([".xlsx", ".xls", ".csv"].includes(ext)) {
    return { extension: ext, category: "excel", mimeType };
  }
  if (ext === ".xml") {
    return { extension: ext, category: "xml", mimeType };
  }
  if (ext === ".pdf") {
    return { extension: ext, category: "pdf", mimeType };
  }
  if ([".doc", ".docx"].includes(ext)) {
    return { extension: ext, category: "word", mimeType };
  }
  if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg"].includes(ext)) {
    return { extension: ext, category: "image", mimeType };
  }
  if ([".zip", ".rar", ".7z", ".tar", ".gz", ".bak"].includes(ext)) {
    return { extension: ext, category: "archive", mimeType };
  }
  if ([".txt", ".log", ".json", ".config", ".ini", ".sql", ".md", ".bat"].includes(ext)) {
    return { extension: ext, category: "text", mimeType };
  }

  return { extension: ext, category: "other", mimeType };
}

export function formatDmyDateTime(msOrDate: number | Date): string {
  const d = msOrDate instanceof Date ? msOrDate : new Date(msOrDate || Date.now());
  if (isNaN(d.getTime())) return "";
  // Hiển thị theo múi giờ Việt Nam (UTC+7) chuẩn dd-mm-yyyy HH:mm
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(vn.getUTCDate()).padStart(2, "0");
  const mm = String(vn.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = String(vn.getUTCFullYear());
  const hh = String(vn.getUTCHours()).padStart(2, "0");
  const min = String(vn.getUTCMinutes()).padStart(2, "0");
  return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
}

function buildSftpConnectOptions(config: NasConfig): SftpClient.ConnectOptions {
  if (!config.enabled) {
    throw new Error("Chưa bật cấu hình NAS SFTP (thiếu NAS_SFTP_HOST trong .env).");
  }

  const opts: SftpClient.ConnectOptions = {
    host: config.host,
    port: config.port,
    username: config.username,
    readyTimeout: 10000,
    retries: 1,
    retry_minTimeout: 800,
  };

  let keyPath = config.privateKeyPath;
  if (keyPath && (keyPath.startsWith("~/") || keyPath.startsWith("~\\"))) {
    const home = process.env.HOME || process.env.USERPROFILE || "";
    if (home) {
      keyPath = [home.replace(/[\\/]+$/, ""), keyPath.slice(2).replace(/^[\\/]+/, "")].join(path.sep);
    }
  }

  if (keyPath && fs.existsSync(keyPath)) {
    opts.privateKey = fs.readFileSync(keyPath);
  }
  if (config.password) {
    opts.password = config.password;
  }

  if (!opts.privateKey && !opts.password) {
    throw new Error(
      `Không tìm thấy SSH Private Key tại '${config.privateKeyPath}' (trên máy local ngoài VPS cần có khóa SSH hoặc truy cập trên domain chính thức).`
    );
  }

  return opts;
}

// ============================================================================
// KẾT NỐI SFTP TÁI SỬ DỤNG (60s KEEP-ALIVE) CHO THAO TÁC DUYỆT NHANH
// ============================================================================
let pooledClient: SftpClient | null = null;
let pooledConnecting: Promise<SftpClient> | null = null;
let pooledIdleTimer: ReturnType<typeof setTimeout> | null = null;
const POOL_IDLE_MS = 60_000;

function resetPooledIdleTimer() {
  if (pooledIdleTimer) {
    clearTimeout(pooledIdleTimer);
  }
  pooledIdleTimer = setTimeout(() => {
    const client = pooledClient;
    pooledClient = null;
    pooledIdleTimer = null;
    if (client) {
      client.end().catch(() => {});
    }
  }, POOL_IDLE_MS);
  if (typeof pooledIdleTimer.unref === "function") {
    pooledIdleTimer.unref();
  }
}

function dropPooledClient(clientToDrop?: SftpClient | null) {
  if (!clientToDrop || pooledClient === clientToDrop) {
    const cur = pooledClient;
    pooledClient = null;
    if (pooledIdleTimer) {
      clearTimeout(pooledIdleTimer);
      pooledIdleTimer = null;
    }
    if (cur) {
      cur.end().catch(() => {});
    }
  }
}

async function acquirePooledClient(): Promise<SftpClient> {
  if (pooledClient && (pooledClient as any).sftp) {
    resetPooledIdleTimer();
    return pooledClient;
  }

  if (pooledConnecting) {
    return pooledConnecting;
  }

  pooledConnecting = (async () => {
    const cfg = getNasConfig();
    const opts = buildSftpConnectOptions(cfg);
    const client = new SftpClient("nas-explorer-pool");

    client.on("close", () => dropPooledClient(client));
    client.on("end", () => dropPooledClient(client));
    client.on("error", () => dropPooledClient(client));

    await client.connect(opts);
    pooledClient = client;
    resetPooledIdleTimer();
    return client;
  })();

  try {
    return await pooledConnecting;
  } finally {
    pooledConnecting = null;
  }
}

export async function withPooledNasSftp<T>(
  fn: (sftp: SftpClient, config: NasConfig) => Promise<T>
): Promise<T> {
  const cfg = getNasConfig();
  let client = await acquirePooledClient();
  try {
    const res = await fn(client, cfg);
    resetPooledIdleTimer();
    return res;
  } catch (err: any) {
    const msg = String(err?.message || "");
    const isConnErr =
      msg.includes("No SFTP connection") ||
      msg.includes("Not connected") ||
      msg.includes("Channel open failure") ||
      msg.includes("ECONNRESET") ||
      msg.includes("Socket closed");

    if (isConnErr) {
      dropPooledClient(client);
      client = await acquirePooledClient();
      const retryRes = await fn(client, cfg);
      resetPooledIdleTimer();
      return retryRes;
    }
    throw err;
  }
}

// ============================================================================
// SEMAPHORE CHO LUỒNG TẢI FILE DUNG LƯỢNG LỚN (TRÁNH QUÁ TẢI KÊNH SFTP)
// ============================================================================
const MAX_CONCURRENT_STREAMS = 4;
let activeStreams = 0;
const streamWaitQueue: Array<() => void> = [];

async function acquireStreamSlot(): Promise<() => void> {
  if (activeStreams < MAX_CONCURRENT_STREAMS) {
    activeStreams++;
  } else {
    await new Promise<void>((resolve) => streamWaitQueue.push(resolve));
    activeStreams++;
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeStreams = Math.max(0, activeStreams - 1);
    const next = streamWaitQueue.shift();
    if (next) next();
  };
}

// ============================================================================
// CÁC NGHIỆP VỤ CHÍNH CỦA Ổ NAS
// ============================================================================

function mapFileInfoToEntry(item: SftpClient.FileInfo, parentSubPath: string): NasEntryItem | null {
  if (!item.name || item.name === "." || item.name === "..") return null;
  if (HIDDEN_SYSTEM_NAMES.has(item.name.trim().toLowerCase())) return null;

  const isDirectory = item.type === "d";
  const relPath = parentSubPath ? `${parentSubPath}/${item.name}` : item.name;
  const { extension, category, mimeType } = classifyFileCategory(item.name, isDirectory);
  const mtime = item.modifyTime || Date.now();

  return {
    name: item.name,
    relativePath: relPath,
    isDirectory,
    size: isDirectory ? 0 : Number(item.size || 0),
    modifiedAt: new Date(mtime).toISOString(),
    modifiedDisplay: formatDmyDateTime(mtime),
    extension,
    category,
    mimeType,
  };
}

export async function browseNasDirectory(
  rawRootId?: string | null,
  rawSubPath?: string | null
): Promise<{
  root: NasRootInfo;
  roots: NasRootInfo[];
  subPath: string;
  breadcrumbs: Array<{ label: string; subPath: string }>;
  entries: NasEntryItem[];
  stats: {
    folderCount: number;
    fileCount: number;
    totalSizeBytes: number;
  };
  connection: {
    host: string;
    port: number;
    username: string;
  };
}> {
  const { root, subPath, remotePath } = resolveNasTarget(rawRootId, rawSubPath);
  const roots = getNasRoots();
  const cfg = getNasConfig();

  const segments = subPath ? subPath.split("/") : [];
  const breadcrumbs: Array<{ label: string; subPath: string }> = [
    { label: root.label, subPath: "" },
  ];
  let acc = "";
  for (const seg of segments) {
    acc = acc ? `${acc}/${seg}` : seg;
    breadcrumbs.push({ label: seg, subPath: acc });
  }

  const entries = await withPooledNasSftp(async (sftp) => {
    const exists = await sftp.exists(remotePath);
    if (!exists) {
      throw new Error(`Thư mục '${subPath || root.remotePath}' không tồn tại trên ổ NAS.`);
    }
    if (exists !== "d") {
      throw new Error(`Đường dẫn '${subPath}' là tệp tin, không phải thư mục.`);
    }

    const rawItems = await sftp.list(remotePath);
    const list: NasEntryItem[] = [];
    for (const item of rawItems) {
      const mapped = mapFileInfoToEntry(item, subPath);
      if (mapped) list.push(mapped);
    }

    list.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) {
        return a.isDirectory ? -1 : 1;
      }
      return viCollator.compare(a.name, b.name);
    });

    return list;
  });

  let folderCount = 0;
  let fileCount = 0;
  let totalSizeBytes = 0;
  for (const entry of entries) {
    if (entry.isDirectory) {
      folderCount++;
    } else {
      fileCount++;
      totalSizeBytes += entry.size;
    }
  }

  return {
    root,
    roots,
    subPath,
    breadcrumbs,
    entries,
    stats: {
      folderCount,
      fileCount,
      totalSizeBytes,
    },
    connection: {
      host: cfg.host,
      port: cfg.port,
      username: cfg.username,
    },
  };
}

function stripDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export async function searchNasDeep(
  rawRootId: string | null | undefined,
  rawSubPath: string | null | undefined,
  keyword: string,
  maxResults = 120
): Promise<{
  results: NasEntryItem[];
  scannedDirs: number;
  truncated: boolean;
}> {
  const { root, subPath, remotePath } = resolveNasTarget(rawRootId, rawSubPath);
  const normQuery = stripDiacritics(keyword.trim());
  if (!normQuery) {
    return { results: [], scannedDirs: 0, truncated: false };
  }

  return await withPooledNasSftp(async (sftp) => {
    const results: NasEntryItem[] = [];
    const queue: Array<{ remoteDir: string; relDir: string; depth: number }> = [
      { remoteDir: remotePath, relDir: subPath, depth: 0 },
    ];

    const MAX_DEPTH = 4;
    const MAX_SCANNED_DIRS = 50;
    const DEADLINE = Date.now() + 7500;
    let scannedDirs = 0;
    let truncated = false;

    while (queue.length > 0) {
      if (
        results.length >= maxResults ||
        scannedDirs >= MAX_SCANNED_DIRS ||
        Date.now() > DEADLINE
      ) {
        truncated = true;
        break;
      }

      const current = queue.shift()!;
      scannedDirs++;

      let items: SftpClient.FileInfo[] = [];
      try {
        items = await sftp.list(current.remoteDir);
      } catch {
        continue;
      }

      for (const item of items) {
        const mapped = mapFileInfoToEntry(item, current.relDir);
        if (!mapped) continue;

        if (stripDiacritics(mapped.name).includes(normQuery)) {
          results.push(mapped);
          if (results.length >= maxResults) {
            truncated = true;
            break;
          }
        }

        if (mapped.isDirectory && current.depth < MAX_DEPTH) {
          queue.push({
            remoteDir: path.posix.join(root.remotePath, ...mapped.relativePath.split("/")),
            relDir: mapped.relativePath,
            depth: current.depth + 1,
          });
        }
      }
    }

    results.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return viCollator.compare(a.name, b.name);
    });

    return { results, scannedDirs, truncated };
  });
}

export async function openNasFileStream(
  rawRootId: string | null | undefined,
  rawSubPath: string | null | undefined,
  rangeHeader?: string | null
): Promise<{
  stream: ReadableStream<Uint8Array>;
  fileName: string;
  mimeType: string;
  totalSize: number;
  contentLength: number;
  status: 200 | 206;
  contentRange?: string;
}> {
  const { subPath, remotePath } = resolveNasTarget(rawRootId, rawSubPath);
  if (!subPath) {
    throw new Error("Thiếu đường dẫn tệp tin cần tải.");
  }

  const cfg = getNasConfig();
  const opts = buildSftpConnectOptions(cfg);
  const releaseSlot = await acquireStreamSlot();
  const sftp = new SftpClient("nas-stream");

  try {
    await sftp.connect(opts);
    const stat = await sftp.stat(remotePath);
    if (!stat || stat.isDirectory) {
      await sftp.end().catch(() => {});
      releaseSlot();
      throw new Error("Đường dẫn không phải là tệp tin hợp lệ.");
    }

    const totalSize = Number(stat.size || 0);
    const fileName = path.posix.basename(remotePath);
    const { mimeType } = classifyFileCategory(fileName, false);

    let start = 0;
    let end = totalSize > 0 ? totalSize - 1 : 0;
    let status: 200 | 206 = 200;
    let contentRange: string | undefined;

    if (rangeHeader && totalSize > 0 && rangeHeader.startsWith("bytes=")) {
      const match = rangeHeader.replace(/bytes=/, "").split("-");
      const reqStart = match[0] ? parseInt(match[0], 10) : 0;
      const reqEnd = match[1] ? parseInt(match[1], 10) : totalSize - 1;
      if (
        !isNaN(reqStart) &&
        !isNaN(reqEnd) &&
        reqStart >= 0 &&
        reqEnd >= reqStart &&
        reqStart < totalSize
      ) {
        start = reqStart;
        end = Math.min(reqEnd, totalSize - 1);
        status = 206;
        contentRange = `bytes ${start}-${end}/${totalSize}`;
      }
    }

    const contentLength = totalSize === 0 ? 0 : end - start + 1;

    if (totalSize === 0) {
      await sftp.end().catch(() => {});
      releaseSlot();
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.close();
          },
        }),
        fileName,
        mimeType,
        totalSize: 0,
        contentLength: 0,
        status: 200,
      };
    }

    const nodeStream = sftp.createReadStream(
      remotePath,
      (status === 206 ? { start, end } : undefined) as any
    ) as unknown as NodeJS.ReadableStream & { destroy?: () => void };

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      try {
        if (typeof nodeStream.destroy === "function") {
          nodeStream.destroy();
        }
      } catch {}
      sftp.end().catch(() => {});
      releaseSlot();
    };

    const webStream = new ReadableStream<Uint8Array>({
      start(controller) {
        nodeStream.on("data", (chunk: Buffer | string) => {
          try {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            controller.enqueue(new Uint8Array(buf));
          } catch {
            cleanup();
          }
        });
        nodeStream.on("end", () => {
          try {
            controller.close();
          } catch {}
          cleanup();
        });
        nodeStream.on("error", (err: Error) => {
          try {
            controller.error(err);
          } catch {}
          cleanup();
        });
      },
      cancel() {
        cleanup();
      },
    });

    return {
      stream: webStream,
      fileName,
      mimeType,
      totalSize,
      contentLength,
      status,
      contentRange,
    };
  } catch (err) {
    await sftp.end().catch(() => {});
    releaseSlot();
    throw err;
  }
}

export async function readNasFileHead(
  rawRootId: string | null | undefined,
  rawSubPath: string | null | undefined,
  maxBytes: number
): Promise<{
  buffer: Buffer;
  totalSize: number;
  truncated: boolean;
  fileName: string;
  category: NasFileCategory;
}> {
  const { subPath, remotePath } = resolveNasTarget(rawRootId, rawSubPath);
  if (!subPath) {
    throw new Error("Thiếu đường dẫn tệp cần xem trước.");
  }

  return await withPooledNasSftp(async (sftp) => {
    const stat = await sftp.stat(remotePath);
    if (!stat || stat.isDirectory) {
      throw new Error("Không thể xem trước thư mục.");
    }

    const totalSize = Number(stat.size || 0);
    const fileName = path.posix.basename(remotePath);
    const { category } = classifyFileCategory(fileName, false);

    if (totalSize === 0) {
      return {
        buffer: Buffer.alloc(0),
        totalSize: 0,
        truncated: false,
        fileName,
        category,
      };
    }

    const readLen = Math.min(totalSize, maxBytes);
    const truncated = totalSize > maxBytes;

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      const rs = sftp.createReadStream(remotePath, {
        start: 0,
        end: readLen - 1,
      } as any) as unknown as NodeJS.ReadableStream & { destroy?: () => void };

      rs.on("data", (chunk: Buffer | string) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      rs.on("end", () => {
        resolve(Buffer.concat(chunks));
      });
      rs.on("error", (err: Error) => {
        reject(err);
      });
    });

    return {
      buffer,
      totalSize,
      truncated,
      fileName,
      category,
    };
  });
}

export async function createNasDirectory(
  rawRootId: string | null | undefined,
  rawParentSubPath: string | null | undefined,
  folderName: string
): Promise<{ relativePath: string; name: string }> {
  const { root, subPath: parentSubPath } = resolveNasTarget(rawRootId, rawParentSubPath);
  const safeName = sanitizeSafeEntryName(folderName);
  const newRelPath = parentSubPath ? `${parentSubPath}/${safeName}` : safeName;
  const newRemotePath = path.posix.join(root.remotePath, ...newRelPath.split("/"));

  await withPooledNasSftp(async (sftp) => {
    const exists = await sftp.exists(newRemotePath);
    if (exists) {
      throw new Error(`Thư mục hoặc tệp '${safeName}' đã tồn tại.`);
    }
    await sftp.mkdir(newRemotePath, true);
  });

  return { relativePath: newRelPath, name: safeName };
}

const MAX_NAS_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB mỗi tệp

export async function uploadFilesToNas(
  rawRootId: string | null | undefined,
  rawFolderSubPath: string | null | undefined,
  files: File[],
  overwrite = false
): Promise<Array<{ name: string; relativePath: string; size: number }>> {
  const { root, subPath: folderSubPath, remotePath: remoteDir } = resolveNasTarget(
    rawRootId,
    rawFolderSubPath
  );

  if (!files || files.length === 0) {
    throw new Error("Chưa chọn tệp tin nào để tải lên.");
  }

  for (const file of files) {
    if (file.size > MAX_NAS_UPLOAD_BYTES) {
      throw new Error(`Tệp '${file.name}' vượt quá giới hạn 100MB/lần tải.`);
    }
  }

  const cfg = getNasConfig();
  const opts = buildSftpConnectOptions(cfg);
  const releaseSlot = await acquireStreamSlot();
  const sftp = new SftpClient("nas-upload");

  try {
    await sftp.connect(opts);
    await sftp.mkdir(remoteDir, true);

    const uploaded: Array<{ name: string; relativePath: string; size: number }> = [];

    for (const file of files) {
      const baseSafeName = sanitizeSafeEntryName(file.name);
      let targetName = baseSafeName;
      let targetRemote = path.posix.join(remoteDir, targetName);

      if (!overwrite) {
        const exists = await sftp.exists(targetRemote);
        if (exists) {
          const ext = path.posix.extname(baseSafeName);
          const stem = ext ? baseSafeName.slice(0, -ext.length) : baseSafeName;
          const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, "");
          targetName = `${stem}_${stamp}${ext}`;
          targetRemote = path.posix.join(remoteDir, targetName);
        }
      }

      const buf = Buffer.from(await file.arrayBuffer());
      await sftp.put(buf, targetRemote);

      const rel = folderSubPath ? `${folderSubPath}/${targetName}` : targetName;
      uploaded.push({
        name: targetName,
        relativePath: rel,
        size: buf.byteLength,
      });
    }

    return uploaded;
  } finally {
    await sftp.end().catch(() => {});
    releaseSlot();
  }
}

export async function renameNasEntry(
  rawRootId: string | null | undefined,
  rawSubPath: string | null | undefined,
  newName: string
): Promise<{ oldRelativePath: string; newRelativePath: string; newName: string }> {
  const { root, subPath, remotePath } = resolveNasTarget(rawRootId, rawSubPath);
  if (!subPath) {
    throw new Error("Không thể đổi tên thư mục gốc của phân vùng NAS.");
  }

  const safeNewName = sanitizeSafeEntryName(newName);
  const parentRel = subPath.includes("/") ? subPath.slice(0, subPath.lastIndexOf("/")) : "";
  const newRelPath = parentRel ? `${parentRel}/${safeNewName}` : safeNewName;
  const newRemotePath = path.posix.join(root.remotePath, ...newRelPath.split("/"));

  if (newRemotePath === remotePath) {
    return {
      oldRelativePath: subPath,
      newRelativePath: newRelPath,
      newName: safeNewName,
    };
  }

  await withPooledNasSftp(async (sftp) => {
    const srcExists = await sftp.exists(remotePath);
    if (!srcExists) {
      throw new Error("Tệp hoặc thư mục cần đổi tên không còn tồn tại.");
    }
    const dstExists = await sftp.exists(newRemotePath);
    if (dstExists) {
      throw new Error(`Tên '${safeNewName}' đã tồn tại trong cùng thư mục.`);
    }
    await sftp.rename(remotePath, newRemotePath);
  });

  return {
    oldRelativePath: subPath,
    newRelativePath: newRelPath,
    newName: safeNewName,
  };
}

export async function deleteNasEntries(
  rawRootId: string | null | undefined,
  rawSubPaths: string[]
): Promise<{ deletedCount: number }> {
  if (!Array.isArray(rawSubPaths) || rawSubPaths.length === 0) {
    throw new Error("Chưa chọn mục nào để xóa.");
  }

  const targets = rawSubPaths.map((sp) => {
    const resolved = resolveNasTarget(rawRootId, sp);
    if (!resolved.subPath || resolved.remotePath === resolved.root.remotePath) {
      throw new Error("Nghiêm cấm xóa thư mục gốc của phân vùng NAS.");
    }
    return resolved;
  });

  let deletedCount = 0;
  await withPooledNasSftp(async (sftp) => {
    for (const t of targets) {
      const kind = await sftp.exists(t.remotePath);
      if (!kind) continue;
      if (kind === "d") {
        await sftp.rmdir(t.remotePath, true);
      } else {
        await sftp.delete(t.remotePath);
      }
      deletedCount++;
    }
  });

  return { deletedCount };
}

const MAX_ZIP_TOTAL_BYTES = 120 * 1024 * 1024; // 120 MB giới hạn nén trực tiếp

export async function buildNasMultiZip(
  rawRootId: string | null | undefined,
  rawSubPaths: string[]
): Promise<{ zipBuffer: Buffer; suggestedName: string; fileCount: number }> {
  if (!Array.isArray(rawSubPaths) || rawSubPaths.length === 0) {
    throw new Error("Chưa chọn tệp hoặc thư mục nào để nén ZIP.");
  }

  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();

  const targets = rawSubPaths.map((sp) => {
    const r = resolveNasTarget(rawRootId, sp);
    if (!r.subPath) {
      throw new Error("Không hỗ trợ nén toàn bộ ổ gốc cùng lúc. Vui lòng chọn thư mục con hoặc tệp cụ thể.");
    }
    return r;
  });

  let totalBytes = 0;
  let fileCount = 0;

  await withPooledNasSftp(async (sftp) => {
    const addRecursive = async (remoteCurrent: string, zipRelPath: string, depth: number) => {
      if (depth > 4) return;
      const stat = await sftp.stat(remoteCurrent);
      if (!stat) return;

      if (stat.isDirectory) {
        const items = await sftp.list(remoteCurrent);
        for (const item of items) {
          if (!item.name || HIDDEN_SYSTEM_NAMES.has(item.name.toLowerCase())) continue;
          await addRecursive(
            path.posix.join(remoteCurrent, item.name),
            `${zipRelPath}/${item.name}`,
            depth + 1
          );
        }
      } else {
        const sz = Number(stat.size || 0);
        if (totalBytes + sz > MAX_ZIP_TOTAL_BYTES) {
          throw new Error(
            "Tổng dung lượng các mục đã chọn vượt 120MB. Vui lòng tải từng tệp lớn trực tiếp để đạt tốc độ tối đa."
          );
        }
        const downloaded = await sftp.get(remoteCurrent);
        const buf = Buffer.isBuffer(downloaded) ? downloaded : Buffer.from(downloaded as any);
        totalBytes += buf.byteLength;
        fileCount++;
        zip.file(zipRelPath, buf);
      }
    };

    for (const t of targets) {
      const entryName = path.posix.basename(t.remotePath);
      await addRecursive(t.remotePath, entryName, 0);
    }
  });

  if (fileCount === 0) {
    throw new Error("Các thư mục đã chọn hiện đang trống, không có tệp để nén.");
  }

  const zipBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 5 },
  });

  const firstBase = path.posix.basename(targets[0].remotePath).replace(/\.[^.]+$/, "");
  const suggestedName =
    targets.length === 1 ? `${firstBase}.zip` : `NAS_${targets[0].root.id}_${targets.length}_muc.zip`;

  return { zipBuffer, suggestedName, fileCount };
}

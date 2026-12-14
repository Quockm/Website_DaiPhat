#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const WORKSPACE_ROOT = path.resolve(__dirname, "..");
const JSZip = require(path.join(WORKSPACE_ROOT, "node_modules", "jszip"));

const VPS_HOST = process.env.DEPLOY_VPS_HOST || "root@103.142.27.52";
const VPS_APP_DIR = process.env.DEPLOY_VPS_DIR || "/var/www/web_dao_tao";

const ROOT_EXACT_WHITELIST = new Set([
  "package.json",
  "package-lock.json",
  "next.config.ts",
  "zalo_worker.js",
]);

function parseArgs(argv) {
  const flags = new Set(argv);
  return {
    runBuild: flags.has("--build"),
    dryRun: flags.has("--dry-run"),
    forceFull: flags.has("--force-full"),
    forceInstall: flags.has("--force-install"),
    forceRestart: flags.has("--force-restart"),
  };
}

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function computeDepsHash(rootDir) {
  const hash = crypto.createHash("sha256");
  const lockPath = path.join(rootDir, "package-lock.json");
  if (fs.existsSync(lockPath)) {
    hash.update(fs.readFileSync(lockPath));
  }
  const pkgPath = path.join(rootDir, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      hash.update(
        JSON.stringify({
          dependencies: pkg.dependencies || {},
          optionalDependencies: pkg.optionalDependencies || {},
        })
      );
    } catch {
      hash.update(fs.readFileSync(pkgPath));
    }
  }
  return hash.digest("hex");
}

function runLocalBuild() {
  console.log("[1/4] Xóa .next cũ và chạy npm run build...");
  const nextDir = path.join(WORKSPACE_ROOT, ".next");
  if (fs.existsSync(nextDir)) {
    fs.rmSync(nextDir, { recursive: true, force: true });
  }
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const res = spawnSync(npmCmd, ["run", "build"], {
    cwd: WORKSPACE_ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (res.status !== 0) {
    throw new Error(`npm run build thất bại với mã lỗi ${res.status}`);
  }
}

function collectLocalFiles() {
  const files = new Map(); // relPath -> { hash, size, buf?, absPath? }
  const nextDir = path.join(WORKSPACE_ROOT, ".next");
  if (!fs.existsSync(nextDir)) {
    throw new Error("Không tìm thấy thư mục .next. Hãy chạy 'npm run build' hoặc thêm cờ --build.");
  }

  const nmRoot = path.join(WORKSPACE_ROOT, "node_modules");
  const extMap = {};

  function walkDir(dirPath, relPrefix, skipNames) {
    if (!fs.existsSync(dirPath)) return;
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      if (skipNames && skipNames.has(entry.name)) continue;
      const full = path.join(dirPath, entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const lst = fs.lstatSync(full);

      if (lst.isSymbolicLink()) {
        if (rel.startsWith(".next/node_modules/")) {
          const real = fs.realpathSync(full);
          extMap[rel.slice(".next/node_modules/".length)] = path
            .relative(nmRoot, real)
            .replace(/\\/g, "/");
        }
        continue;
      }

      if (lst.isDirectory()) {
        // Riêng .next/node_modules vẫn cần đi sâu để gom các symlink của scoped packages (@li0ard/jp2...)
        walkDir(full, rel, null);
      } else if (lst.isFile()) {
        if (rel.startsWith(".next/node_modules/")) continue;
        const buf = fs.readFileSync(full);
        files.set(rel, {
          hash: sha256Buffer(buf),
          size: buf.length,
          absPath: full,
        });
      }
    }
  }

  // Scope 1: .next/ (bỏ cache & dev, giữ node_modules để trích extMap symlink)
  walkDir(nextDir, ".next", new Set(["cache", "dev"]));
  const extJsonBuf = Buffer.from(JSON.stringify(extMap, null, 2), "utf8");
  files.set(".next/turbopack-externals.json", {
    hash: sha256Buffer(extJsonBuf),
    size: extJsonBuf.length,
    buf: extJsonBuf,
  });

  // Scope 2: public/ (bỏ qua public/uploads)
  const publicDir = path.join(WORKSPACE_ROOT, "public");
  if (fs.existsSync(publicDir)) {
    walkDir(publicDir, "public", new Set(["uploads"]));
  }

  // Scope 3: Root whitelisted files
  for (const entry of fs.readdirSync(WORKSPACE_ROOT, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (entry.name === ".deploy-manifest.json") continue;
    if (ROOT_EXACT_WHITELIST.has(entry.name) || entry.name.endsWith(".json")) {
      const full = path.join(WORKSPACE_ROOT, entry.name);
      const buf = fs.readFileSync(full);
      files.set(entry.name, {
        hash: sha256Buffer(buf),
        size: buf.length,
        absPath: full,
      });
    }
  }

  let buildId = "";
  const buildIdPath = path.join(nextDir, "BUILD_ID");
  if (fs.existsSync(buildIdPath)) {
    buildId = fs.readFileSync(buildIdPath, "utf8").trim();
  }

  return {
    files,
    depsHash: computeDepsHash(WORKSPACE_ROOT),
    externalsCount: Object.keys(extMap).length,
    buildId,
  };
}

function inspectRemoteState() {
  const remoteNodeScript = `
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execSync } = require("child_process");

const root = ${JSON.stringify(VPS_APP_DIR)};
const files = {};
const rootWhitelist = new Set(${JSON.stringify(Array.from(ROOT_EXACT_WHITELIST))});

function sha256File(p) {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function walk(dirPath, relPrefix, skipNames) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (skipNames && skipNames.has(entry.name)) continue;
    const full = path.join(dirPath, entry.name);
    const rel = relPrefix ? relPrefix + "/" + entry.name : entry.name;
    let lst;
    try {
      lst = fs.lstatSync(full);
    } catch {
      continue;
    }
    if (lst.isSymbolicLink()) continue;
    if (lst.isDirectory()) {
      walk(full, rel, null);
    } else if (lst.isFile()) {
      files[rel] = sha256File(full);
    }
  }
}

walk(path.join(root, ".next"), ".next", new Set(["cache", "dev", "node_modules"]));
walk(path.join(root, "public"), "public", new Set(["uploads"]));

if (fs.existsSync(root)) {
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (entry.name === ".deploy-manifest.json") continue;
    if (rootWhitelist.has(entry.name) || entry.name.endsWith(".json")) {
      const full = path.join(root, entry.name);
      try {
        if (!fs.lstatSync(full).isSymbolicLink()) {
          files[entry.name] = sha256File(full);
        }
      } catch {}
    }
  }
}

const depsHashObj = crypto.createHash("sha256");
const lockPath = path.join(root, "package-lock.json");
if (fs.existsSync(lockPath)) depsHashObj.update(fs.readFileSync(lockPath));
const pkgPath = path.join(root, "package.json");
if (fs.existsSync(pkgPath)) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    depsHashObj.update(JSON.stringify({
      dependencies: pkg.dependencies || {},
      optionalDependencies: pkg.optionalDependencies || {},
    }));
  } catch {
    depsHashObj.update(fs.readFileSync(pkgPath));
  }
}

let manifestDepsHash = "";
const manifestPath = path.join(root, ".deploy-manifest.json");
if (fs.existsSync(manifestPath)) {
  try {
    const mf = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (mf && mf.depsHash) manifestDepsHash = String(mf.depsHash);
  } catch {}
}

let workerOnline = false;
try {
  const pm2Raw = execSync("pm2 jlist", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const list = JSON.parse(pm2Raw);
  const worker = list.find((p) => p.name === "zalo_worker");
  workerOnline = Boolean(worker && worker.pm2_env && worker.pm2_env.status === "online");
} catch {}

process.stdout.write(JSON.stringify({
  files,
  depsHash: manifestDepsHash || depsHashObj.digest("hex"),
  hasNodeModules: fs.existsSync(path.join(root, "node_modules")),
  hasEnv: fs.existsSync(path.join(root, ".env")),
  workerOnline,
}));
`;

  const res = spawnSync("ssh", [VPS_HOST, "node -"], {
    input: remoteNodeScript,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });

  if (res.status !== 0) {
    throw new Error(
      `Không thể kiểm tra trạng thái VPS (${VPS_HOST}): ${res.stderr || res.stdout || "exit " + res.status}`
    );
  }

  const out = (res.stdout || "").trim();
  try {
    return JSON.parse(out);
  } catch (err) {
    throw new Error(`Phản hồi JSON từ VPS không hợp lệ: ${out.slice(0, 300)}`);
  }
}

function buildRemoteApplyBashScript() {
  // Dùng \n chuẩn Unix, KHÔNG để \r xuất hiện khi chạy qua bash -s
  return [
    "set -e",
    `cd ${VPS_APP_DIR}`,
    "mkdir -p public/uploads",
    "python3 - <<'PYEOF'",
    "import json, os, shutil, zipfile",
    `app_dir = ${JSON.stringify(VPS_APP_DIR)}`,
    "zip_path = '/tmp/web_dao_tao_delta.zip'",
    "with zipfile.ZipFile(zip_path, 'r') as zf:",
    "    meta = json.loads(zf.read('_delta_meta.json').decode('utf-8'))",
    "    for info in zf.infolist():",
    "        name = info.filename.replace('\\\\', '/')",
    "        if name == '_delta_meta.json' or name.endswith('/'):",
    "            continue",
    "        norm = os.path.normpath(name)",
    "        if os.path.isabs(norm) or norm.startswith('..'):",
    "            raise ValueError(f'Unsafe zip path: {name}')",
    "        dest = os.path.join(app_dir, norm)",
    "        os.makedirs(os.path.dirname(dest), exist_ok=True)",
    "        with zf.open(info, 'r') as src, open(dest, 'wb') as dst:",
    "            shutil.copyfileobj(src, dst)",
    "",
    "deleted = meta.get('deleted', [])",
    "for rel in deleted:",
    "    rel = rel.replace('\\\\', '/')",
    "    if not rel.startswith('.next/') or '..' in rel.split('/'):",
    "        continue",
    "    if rel.startswith('.next/cache/') or rel.startswith('.next/node_modules/'):",
    "        continue",
    "    target = os.path.join(app_dir, rel)",
    "    if os.path.isfile(target) or os.path.islink(target):",
    "        os.remove(target)",
    "",
    "for sub in ('.next/server', '.next/static'):",
    "    sub_path = os.path.join(app_dir, sub)",
    "    if os.path.isdir(sub_path):",
    "        for cur, dirs, files in os.walk(sub_path, topdown=False):",
    "            if not dirs and not files:",
    "                try:",
    "                    os.rmdir(cur)",
    "                except OSError:",
    "                    pass",
    "",
    "manifest = {",
    "    'deployedAt': meta.get('deployedAt'),",
    "    'buildId': meta.get('buildId'),",
    "    'addedCount': meta.get('addedCount'),",
    "    'modifiedCount': meta.get('modifiedCount'),",
    "    'deletedCount': len(deleted),",
    "    'depsChanged': meta.get('depsChanged'),",
    "    'depsHash': meta.get('depsHash'),",
    "    'workerChanged': meta.get('workerChanged'),",
    "}",
    "with open(os.path.join(app_dir, '.deploy-manifest.json'), 'w', encoding='utf-8') as mf:",
    "    json.dump(manifest, mf, indent=2)",
    "print(f\"APPLIED_DELTA added={meta.get('addedCount')} modified={meta.get('modifiedCount')} deleted={len(deleted)}\")",
    "PYEOF",
    "",
    "if [ ! -f .env ] && [ -f .env.example_deploy ]; then cp .env.example_deploy .env; fi",
    "rm -f .env.example_deploy /tmp/web_dao_tao_delta.zip",
    "grep -q '^JWT_SECRET=' .env || echo \"JWT_SECRET=$(openssl rand -hex 48)\" >> .env",
    "if [ -f admin_key.json ]; then chmod 600 admin_key.json; fi",
    "",
    "DEPS_CHANGED=$(python3 -c \"import json; print('1' if json.load(open('.deploy-manifest.json')).get('depsChanged') else '0')\")",
    "WORKER_CHANGED=$(python3 -c \"import json; print('1' if json.load(open('.deploy-manifest.json')).get('workerChanged') else '0')\")",
    "",
    "if [ \"$DEPS_CHANGED\" = \"1\" ]; then",
    "  echo '>>> Dependencies changed -> running npm install --omit=dev...'",
    "  npm install --omit=dev --no-audit --no-fund",
    "else",
    "  echo '>>> Dependencies unchanged -> skipping npm install'",
    "fi",
    "",
    "node - <<'NODEEOF'",
    "const fs = require('fs'), path = require('path'), mf = '.next/turbopack-externals.json';",
    "const nmNextDir = '.next/node_modules';",
    "const expected = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : {};",
    "function cleanStaleLinks(dir, relBase) {",
    "  if (!fs.existsSync(dir)) return;",
    "  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {",
    "    const full = path.posix.join(dir, entry.name);",
    "    const rel = relBase ? path.posix.join(relBase, entry.name) : entry.name;",
    "    const lst = fs.lstatSync(full);",
    "    if (lst.isSymbolicLink()) {",
    "      if (!Object.prototype.hasOwnProperty.call(expected, rel)) {",
    "        fs.rmSync(full, { recursive: true, force: true });",
    "      }",
    "    } else if (lst.isDirectory()) {",
    "      cleanStaleLinks(full, rel);",
    "      if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);",
    "    }",
    "  }",
    "}",
    "cleanStaleLinks(nmNextDir, '');",
    "for (const [k, v] of Object.entries(expected)) {",
    "  const base = k.replace(/-[0-9a-f]{16}$/, '');",
    "  const cand = fs.existsSync(path.join('node_modules', v)) ? v : base;",
    "  const lp = path.posix.join(nmNextDir, k);",
    "  fs.mkdirSync(path.dirname(lp), { recursive: true });",
    "  fs.rmSync(lp, { recursive: true, force: true });",
    "  fs.symlinkSync(path.posix.relative(path.posix.dirname(lp), path.posix.join('node_modules', cand)), lp);",
    "}",
    "NODEEOF",
    "",
    "(pm2 restart web_dao_tao --update-env || pm2 start npm --name 'web_dao_tao' -- start)",
    "if [ \"$WORKER_CHANGED\" = \"1\" ]; then",
    "  echo '>>> zalo_worker/deps changed -> restarting zalo_worker...'",
    "  (pm2 restart zalo_worker --update-env || pm2 start zalo_worker.js --name 'zalo_worker')",
    "else",
    "  echo '>>> zalo_worker unchanged -> skipping worker restart'",
    "fi",
    "pm2 save",
    "pm2 status",
    "sleep 2",
    "curl -sI http://127.0.0.1:3000 | head -n 8",
    "",
  ].join("\n");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.runBuild) {
    runLocalBuild();
  }

  console.log("[2/4] Quét SHA-256 tại máy Local & đối chiếu trực tiếp với VPS...");
  const localState = collectLocalFiles();
  const remoteState = inspectRemoteState();

  const depsChanged =
    opts.forceInstall ||
    !remoteState.hasNodeModules ||
    localState.depsHash !== remoteState.depsHash;

  const added = [];
  const modified = [];
  let unchangedCount = 0;
  let totalManagedBytes = 0;
  let uploadRawBytes = 0;

  for (const [rel, info] of localState.files.entries()) {
    totalManagedBytes += info.size;
    const remoteHash = remoteState.files[rel];
    // npm install --omit=dev trên Linux tự chỉnh metadata trong package-lock.json trên VPS;
    // chỉ đẩy lại package-lock.json khi depsHash thực sự thay đổi hoặc --force-full.
    if (rel === "package-lock.json" && remoteHash && !depsChanged && !opts.forceFull) {
      unchangedCount += 1;
      continue;
    }
    if (opts.forceFull) {
      if (!remoteHash) added.push(rel);
      else modified.push(rel);
      uploadRawBytes += info.size;
    } else if (!remoteHash) {
      added.push(rel);
      uploadRawBytes += info.size;
    } else if (remoteHash !== info.hash) {
      modified.push(rel);
      uploadRawBytes += info.size;
    } else {
      unchangedCount += 1;
    }
  }

  // Nếu VPS chưa có .env mà local có .env -> đính kèm .env.example_deploy
  let includeEnvTemplate = false;
  const localEnvPath = path.join(WORKSPACE_ROOT, ".env");
  if (!remoteState.hasEnv && fs.existsSync(localEnvPath)) {
    includeEnvTemplate = true;
    uploadRawBytes += fs.statSync(localEnvPath).size;
  }

  // Chỉ xóa các file cũ thuộc .next/ không còn tồn tại trong bản build mới
  const deleted = [];
  for (const rel of Object.keys(remoteState.files)) {
    if (!rel.startsWith(".next/")) continue;
    if (rel.startsWith(".next/cache/") || rel.startsWith(".next/node_modules/")) continue;
    if (!localState.files.has(rel)) {
      deleted.push(rel);
    }
  }

  const workerChanged =
    added.includes("zalo_worker.js") ||
    modified.includes("zalo_worker.js") ||
    depsChanged ||
    !remoteState.workerOnline;

  const savedBytes = Math.max(0, totalManagedBytes - uploadRawBytes);
  const savedPct =
    totalManagedBytes > 0 ? ((savedBytes / totalManagedBytes) * 100).toFixed(1) : "0.0";

  console.log("────────────────────────────────────────────────────────");
  console.log(`  Tổng file bản build Local : ${localState.files.size} files (${formatBytes(totalManagedBytes)})`);
  console.log(`  Giữ nguyên trên VPS       : ${unchangedCount} files (bỏ qua)`);
  console.log(`  Thêm mới (added)          : ${added.length} files`);
  console.log(`  Thay đổi (modified)       : ${modified.length} files`);
  console.log(`  Xóa chunk cũ (.next)      : ${deleted.length} files`);
  console.log(`  Dung lượng cần đẩy        : ${formatBytes(uploadRawBytes)} (tiết kiệm ${savedPct}%)`);
  console.log(`  npm install trên VPS      : ${depsChanged ? "CÓ" : "KHÔNG (bỏ qua)"}`);
  console.log(`  Restart zalo_worker       : ${workerChanged ? "CÓ" : "KHÔNG (giữ nguyên)"}`);
  console.log("────────────────────────────────────────────────────────");

  if (added.length + modified.length > 0 && added.length + modified.length <= 25) {
    for (const f of added) console.log(`  + [ADD] ${f}`);
    for (const f of modified) console.log(`  ~ [MOD] ${f}`);
  }
  if (deleted.length > 0 && deleted.length <= 15) {
    for (const f of deleted) console.log(`  - [DEL] ${f}`);
  }

  if (opts.dryRun) {
    console.log("[DRY-RUN] Chưa đẩy gì lên VPS.");
    return;
  }

  if (
    added.length === 0 &&
    modified.length === 0 &&
    deleted.length === 0 &&
    !includeEnvTemplate &&
    !opts.forceRestart &&
    !opts.forceInstall
  ) {
    console.log("✓ VPS đã đồng bộ 100% với bản build hiện tại (0 file thay đổi, 0 KB upload).");
    return;
  }

  const tmpZipPath = path.join(os.tmpdir(), `web_dao_tao_delta_${process.pid}.zip`);

  try {
    console.log("[3/4] Đang nén gói Delta...");
    const zip = new JSZip();
    for (const rel of [...added, ...modified]) {
      const entry = localState.files.get(rel);
      const data = entry.buf ? entry.buf : fs.readFileSync(entry.absPath);
      zip.file(rel, data);
    }
    if (includeEnvTemplate) {
      zip.file(".env.example_deploy", fs.readFileSync(localEnvPath));
    }

    const deltaMeta = {
      deployedAt: new Date().toISOString(),
      buildId: localState.buildId,
      addedCount: added.length,
      modifiedCount: modified.length,
      deleted,
      depsChanged,
      depsHash: localState.depsHash,
      workerChanged,
      externalsCount: localState.externalsCount,
    };
    zip.file("_delta_meta.json", JSON.stringify(deltaMeta, null, 2));

    const zipBuf = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });
    fs.writeFileSync(tmpZipPath, zipBuf);
    console.log(`DELTA_ZIP_READY: ${formatBytes(zipBuf.length)} (${added.length + modified.length} files)`);

    console.log(`[4/4] Đang tải gói Delta lên ${VPS_HOST} và áp dụng...`);
    const scpRes = spawnSync("scp", [tmpZipPath, `${VPS_HOST}:/tmp/web_dao_tao_delta.zip`], {
      stdio: "inherit",
    });
    if (scpRes.status !== 0) {
      throw new Error(`scp thất bại với mã lỗi ${scpRes.status}`);
    }

    const bashScript = buildRemoteApplyBashScript();
    const sshRes = spawnSync("ssh", [VPS_HOST, "bash -s"], {
      input: bashScript,
      stdio: ["pipe", "inherit", "inherit"],
      encoding: "utf8",
    });
    if (sshRes.status !== 0) {
      throw new Error(`Áp dụng trên VPS thất bại với mã lỗi ${sshRes.status}`);
    }

    console.log("✓ Delta Deploy lên VPS hoàn tất!");
  } finally {
    if (fs.existsSync(tmpZipPath)) {
      fs.rmSync(tmpZipPath, { force: true });
    }
  }
}

main().catch((err) => {
  console.error("DEPLOY_DELTA_ERROR:", err.message || err);
  process.exit(1);
});

# INFRASTRUCTURE CONTEXT: SYNOLOGY NAS CONNECTION SPEC
Project: Web_dao_tao_modern (HB SmartEdu / HB LMS)

## 1. NAS Hardware & System
- **Device Model:** Synology DS425+
- **OS Version:** DSM 7.2
- **Network Topology:** Behind VNPT Fiber Router (Port Forwarding / Virtual Server configured for TCP 22888)
- **Current Public WAN IP:** 14.161.44.90 (Dynamic - ALWAYS use DDNS Hostname below for connections)

## 2. SFTP / SSH Connection Endpoints
- **Protocol:** SFTP (SSH File Transfer Protocol)
- **DDNS Hostname:** `hoabinhbackup.synology.me`
- **Port:** `22888` (Custom TCP port; standard port 21/22 is NOT exposed)
- **Username:** `dev_backup` (Standard user in `users` group, non-admin)

## 3. Authentication (Passwordless SSH Key)
- **Auth Method:** Ed25519 Public Key Authentication (No password required in scripts/env)
- **Authorized Key on NAS:** `/var/services/homes/dev_backup/.ssh/authorized_keys`
- **Public Key Identifier:** `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFroTB526c8iaTf3BF5QicJz7jW+q0yEWNJP5jgzVqAI e-learning-backup-vps`
- **VPS Private Key Path:** `~/.ssh/id_ed25519` (or configure via `NAS_SSH_PRIVATE_KEY_PATH` in `.env`)

## 4. Storage Directory & Path Mapping
- **SFTP Chroot Status:** Disabled (Required on DSM 7.2 so SSHD can read `/var/services/homes/dev_backup/.ssh/authorized_keys`)
- **Target Shared Folder Path (SFTP Root-relative):** `/Backup_Web_LMS`
- **Full DSM Volume Path (if referenced internally):** `/volume1/Backup_Web_LMS`
- **Recycle Bin (`#recycle`):** Disabled on `Backup_Web_LMS` (Deleted old backups/files free disk space immediately; history managed via NAS Snapshot)
- **Access Isolation:** `dev_backup` ONLY has Read/Write access to `/Backup_Web_LMS`. Do NOT write files to `/home`.

## 5. Firewall & Network Whitelist Constraints (CRITICAL FOR DEV/TESTING)
- **NAS DSM Firewall Status:** Enabled & Strictly Enforced on TCP Port `22888`:
  1. **ALLOW:** Local Office LAN (`192.168.1.0/24`) -> All Ports
  2. **ALLOW:** Production VPS (`180.93.138.14`) -> TCP Port `22888`
  3. **DENY:** All other external public IPs (`0.0.0.0/0`) -> TCP Port `22888`
- **Important Note for Antigravity Agent:**
  - Direct connection tests executed from Google Antigravity's cloud container IP will time out / be blocked by the NAS Firewall because only `180.93.138.14` and local LAN `192.168.1.0/24` are whitelisted.
  - Run connection verification either on the Production VPS (`180.93.138.14`) or a local machine inside the `192.168.1.0/24` LAN.

## 6. Implementation Guidelines for `Web_dao_tao_modern`
- Store connection parameters in `.env`:
  ```env
  NAS_SFTP_HOST=hoabinhbackup.synology.me
  NAS_SFTP_PORT=22888
  NAS_SFTP_USER=dev_backup
  NAS_SFTP_PRIVATE_KEY_PATH=/root/.ssh/id_ed25519
  NAS_SFTP_BASE_DIR=/Backup_Web_LMS


---

## 7. Cấu hình riêng cho Web Đào Tạo Đại Phát (`103.142.27.52`)
- **VPS IP:** `103.142.27.52` (`/var/www/web_dao_tao`)
- **SFTP Host & Port:** `hoabinhbackup.synology.me:22888` (dùng chung cổng SFTP hệ thống, cách ly hoàn toàn bằng User & Shared Folder riêng)
- **Username:** `admindp`
- **Public Key Identifier:** `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDFL6LfOmyUtJqNAL6qWnIYAVb78w1NXaOny3fux5NT3 web-daotao-vps`
- **VPS Private Key Path:** `/root/.ssh/id_ed25519`
- **Target Shared Folder Path (SFTP Root-relative):** `/Web_DaoTao_Files` (DSM path: `/volume1/Web_DaoTao_Files`)
- **Authorized Key trên NAS:** `/var/services/homes/admindp/.ssh/authorized_keys`
- **DSM Firewall Rule cần thêm:** ALLOW `103.142.27.52` -> TCP Port `22888`
- **API Kiểm tra kết nối & Đồng bộ bù:** `GET /api/nas/status` và `POST /api/nas/status`

---
name: daiphat-checkin-qr-zalo
description: >-
  Use when working on Check-in Sát hạch, Check-in Tốt nghiệp, VietQR fee
  generation, hardware QR/CCCD scanner guns, NAS SFTP archive, or Zalo OA /
  ZNS automation (zalo_worker.js).
---

# Đại Phát Check-in, Hardware Scanners, VietQR, NAS & Zalo OA

## Check-in Sát hạch (`/exams/checkin`, `/exams/checkin/scanner`)
- **Form Factor**: Tablet-friendly fast approval dashboard + gate scanner UI (`LT` & `TH`). Keep `STT` and candidate photo large and high-contrast; keep queues compact (`STT`-focused) so long rows do not overflow.
- **Hardware 2D Barcode Gun Handling**:
  - Prevent default/browser hijacking when a hardware scanner injects a URL-like payload or Enter key outside focused inputs; route scanner keystreams cleanly into the scan handler.
  - Extract 12-digit `CCCD` reliably from Vietnamese chip-ID QR strings (`cccd|cmnd|HoTen|ddmmyyyy|...`), raw 12-digit inputs, or QR/URL strings before lookup.

## Check-in Tốt nghiệp (`/exams/graduation/checkin`, `/exams/graduation/checkin/scanner`)
- **Scope**: Applies **exclusively to Đại Phát Ô tô** students (distinct from Sát hạch).
- **Workflow & UI**:
  - Desktop-optimized layout for both scanner station and reviewer station.
  - Scanning `CCCD` immediately triggers printing an 80mm thermal fee receipt (`dd-mm-yyyy HH:mm` 24h timestamp) for that graduation day.
  - **Hình** and **Luật** exams can run in parallel.
  - Print `STT` prominently at the top of dossiers and index/search admin lookup by **`STT`** (not `SBD`).

## VietQR & Storage (`/courses/qr-generator`)
- Accessible from both Phòng Đào tạo and Phòng Kế toán (`?dept=ke-toan`).
- Persist generated fee batches, QR metadata, exam minutes, and student lists in SQL Server (`dp_system`) for audit/re-check.

## NAS SFTP & Zalo OA Automation
- **NAS (`src/app/api/nas/`, `/records/exam-archive`)**: Uses `ssh2-sftp-client` with per-device/IP approval (`App_NAS_AccessDevices`). Report storage separates **BC1** (by course) from **Tốt nghiệp**, **BC2**, and **Sát hạch** (by exam period).
- **Zalo OA (`src/actions/zalo.ts`, `zalo_worker.js`)**: Automatically checks and refreshes 25-hour Access Tokens using Refresh Tokens (`-216` token expiry handling); runs alongside Next.js via `npm run dev:all` / `npm run start:all`.

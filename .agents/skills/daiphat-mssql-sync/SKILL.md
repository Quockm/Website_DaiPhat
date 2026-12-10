---
name: daiphat-mssql-sync
description: >-
  Use when querying, migrating, or syncing Excel/external data into SQL Server
  (dp_system via mssql), updating App_PhuongTien, App_GiaoVien, App_Khoa,
  App_HocVien_V2, or running scratch DB scripts.
---

# Đại Phát SQL Server (`dp_system`) Sync & Query Workflow

## Connection Pattern
- **App / Server Actions**: Always reuse `getDbConnection(process.env.SQL_DATABASE || "dp_system")` from `src/lib/db.ts`. Never create ad-hoc global pools inside route handlers.
- **Scratch Scripts** (stored outside workspace in conversation `scratch/`):
  ```js
  const path = require("path");
  const wsRequire = require("module").createRequire(path.join(process.cwd(), "package.json"));
  wsRequire("dotenv").config({ path: ".env.local" });
  wsRequire("dotenv").config();
  const sql = wsRequire("mssql");
  ```
- **Sandbox Rule**: Parse Excel, diff payloads, and verify output JSON inside the sandbox (`BypassSandbox: false`). Only run the script connecting to `SQL_SERVER_NAME` with `BypassSandbox: true`.

## Bulk Import / Update Safety Workflow
1. **Inspect Schema First**: Query `INFORMATION_SCHEMA.COLUMNS` (e.g. `DATA_TYPE`, `CHARACTER_MAXIMUM_LENGTH`) for target columns before building SQL parameters.
2. **Pre-Update Backup**: Export `SELECT * FROM dbo.<Table> ORDER BY Id` to a JSON backup file before mutating any rows.
3. **Preserve Records & Fields**:
   - Do **not** delete existing rows unless explicitly instructed.
   - Do **not** overwrite populated DB fields with empty/blank Excel cells.
   - Isolate center scope using `TrungTam` (`'Đại Phát'`, `'Tiến Thành'`, `'Đã thanh lý'`).
4. **Transactional Parameterized Updates**: Execute all `UPDATE` / `INSERT` statements using parameterized `sql.Request(tx)` inside `new sql.Transaction(pool)` with per-statement `rowsAffected[0]` checks.
5. **Post-Update Verification & Cache Invalidation**:
   - Export post-update JSON and assert exact row counts, center counts, and spot-checked values.
   - After mutating `App_PhuongTien` or `App_GiaoVien` expiry fields (`HanGPTL`, `HanPhiDAT`, `HanGPLX`), call `invalidateExpiryNotificationsCache()` from `@/lib/system-notifications` so notification bell alerts refresh immediately.

## Table Date Conventions (`src/lib/date-utils.ts`)
- **`dd-mm-yyyy` (`toDmyDash`)**: `App_Khoa`, `App_DieuChinh_Khoa`, `App_PhuongTien` (`HanGPTL`, `HanPhiDAT`), `App_GiaoVien` (`NgaySinh`, `HanGPLX`, `HanCCCD`, `NgayKy` when `nvarchar`).
- **`dd/mm/yyyy` (`toDmySlash`)**: Student/record tables formatted with slashes (e.g. `App_HocVien_V2`, `absent_records_inventory`).
- **`yyyy-mm-dd` (`toIsoYmd`)**: SQL `DATE` or ISO columns (`exam_schedules`, `practice_date`).

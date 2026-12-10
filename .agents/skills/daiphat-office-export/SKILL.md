---
name: daiphat-office-export
description: >-
  Use when importing, parsing, previewing, or exporting Word (.docx via
  docxtemplater/pizzip), Excel (.xlsx via xlsx/exceljs), PDF cards/minutes
  (jspdf), or 80mm thermal bills (react-to-print) such as Quyết định mở khóa,
  Giáo án Ô tô/Mô tô, Hợp đồng đào tạo, Thẻ đào tạo, Biên bản Tốt nghiệp/Sát hạch.
---

# Đại Phát Office Export, Preview & Excel Import Guide

## Strict Date Formatting Rules
- **Word & Excel Exports / UI Inputs**: Always format dates as `dd-mm-yyyy` using `toDmyDash()` (`src/lib/date-utils.ts`).
- **80mm Thermal Check-in Bills**: Use 24-hour `dd-mm-yyyy HH:mm` format.
- **Never** output raw JS `Date.toString()` strings (e.g. `Wed Jan 01 2025 07:00:00 GMT+0700 ...`), raw Excel `Date` objects, or `mm/dd/yyyy` strings (`new Date("12/08/2026")`).

## Excel Parsing Pitfalls (`xlsx`)
- Always read workbooks with `{ cellDates: false }` and `XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" })`.
- Convert numeric Excel serial dates via `XLSX.SSF.parse_date_code(rawVal)` instead of `new Date()` to avoid `-1 day` pre-1975 timezone shifts.
- Normalize known Excel auto-date corruptions (e.g. `"12-Dec"`, `"13-Dec"`, `"12-12-2025"` in `TrinhDoVanHoa` -> `"12/12"`).
- Restore dropped leading zeros on numeric cells: pad 11-digit `CCCD` -> 12 digits (`"0" + cccd`) and 8–9 digit Vietnamese phone numbers -> leading `"0"`.

## Preview-Before-Download Pattern
- Follow the inline preview flow implemented in:
  - Quyết định mở khóa
  - Giáo án Ô tô (`/lesson-plans/oto`) & Giáo án Mô tô (`/lesson-plans/moto`)
  - Hợp đồng đào tạo (`/records/contracts`)
- Render structured document/table preview in the UI (using the exact same sanitized `dd-mm-yyyy` payload) before triggering `.docx` (`docxtemplater`/`pizzip`), `.xlsx` (`exceljs`/`xlsx`), or `.pdf` (`jspdf`) downloads.

## Training Cards (`/courses/training-cards`)
- Use `src/lib/training-cards.ts` and `TrainingCardsClient.tsx` for generating student training cards.
- Supports both **Ô tô** (`B`, `B1`, `B2`, `C1`, `C`, ...) and **Mô tô** (`A1`, `A`) templates/categories; verify license class matching when updating card generation rules.

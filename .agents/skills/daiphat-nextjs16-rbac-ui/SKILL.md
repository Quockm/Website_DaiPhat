---
name: daiphat-nextjs16-rbac-ui
description: >-
  Use when creating or modifying Next.js 16 App Router pages, Server Components,
  Client Components, Server Actions, navigation menus, or role permissions in
  web_dao_tao_modern.
---

# Next.js 16, SSR Hydration & 8-Role RBAC Conventions

## Next.js 16.2.9 Breaking Conventions
- Read `node_modules/next/dist/docs/` before relying on Next.js APIs that changed in v16.
- `params` and `searchParams` in `page.tsx` and `layout.tsx` are `Promise<...>` and **must be `await`ed** before reading properties.
- Request interception lives in `src/proxy.ts` (Next.js 16 convention instead of legacy `middleware.ts`).

## SSR Hydration Safety Rules
- Never evaluate `new Date()`, `toLocaleDateString()`, `Math.random()`, `typeof window !== "undefined"`, or `localStorage` inline during initial render of a Client Component.
- Pass deterministic server-formatted strings (`dd-mm-yyyy` via `src/lib/date-utils.ts`) from Server Components into Client Components.
- Pass URL query filters (e.g. `?center=`, `?status=`, `?expiry=`) from `await searchParams` in `page.tsx` as props alongside a composite `key` (e.g. `key={`${center}:${status}`}`) so Client Components initialize deterministically without requiring `useSearchParams()`/`<Suspense>` boilerplate.

## 8-Role Dynamic RBAC (`src/lib/permissions.ts`)
- Valid system roles: `Admin`, `Đào tạo`, `Khảo thí`, `Tuyển sinh Văn phòng`, `Tuyển sinh Sân`, `Kế toán`, `Lưu trữ`, `Tư vấn` (plus legacy alias `Tuyển Sinh` normalized to `Tuyển sinh Văn phòng`).
- Always guard mutating Server Actions and sensitive API routes with `requireModulePermission("<module_id>")` from `src/lib/auth.ts`.
- Gate UI links and panels using `hasPermission` / `isRoleAllowedForModule` against the live `rbacMatrix`.

## Navigation, Header & Verification Wiring
- When adding or moving a route, update all three locations consistently:
  1. `src/components/Sidebar.tsx`: place under the matching department `section` (`Bàn làm việc chung`, `Tuyển sinh & Sân tập`, `Phòng Đào tạo`, `Khảo thí & Sát hạch`, `Phòng Kế toán`, `Văn thư & Lưu trữ`, `Tư vấn & CSKH (Zalo OA)`, `Quản trị Hệ thống`).
  2. `src/components/AppShell.tsx`: map `sectionGroup` + `pageTitle` breadcrumb (and fullscreen/print layout exclusion list if standalone).
  3. `src/components/CommandPalette.tsx`: register quick search (`Ctrl+K`) entries.
- Always run `npx tsc --noEmit` after edits and fix any type errors before completing work.

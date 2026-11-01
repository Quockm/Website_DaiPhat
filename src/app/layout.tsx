import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import AppShell from "@/components/AppShell";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Đại Phát - Phần mềm Quản lý Đào tạo",
  description: "Hệ thống quản lý trung tâm đào tạo lái xe",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

import { Suspense } from "react";
import { getSession } from "@/lib/auth";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getSession();

  return (
    <html lang="vi">
      <body className={`${inter.className} bg-slate-50 text-slate-900`}>
        <Suspense fallback={<div className="min-h-screen bg-slate-50">{children}</div>}>
          <AppShell user={session}>
            {children}
          </AppShell>
        </Suspense>
      </body>
    </html>
  );
}

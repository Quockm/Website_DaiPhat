import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import AppShell from "@/components/AppShell";
import { Suspense } from "react";
import { getSession } from "@/lib/auth";
import { getLiveRbacMatrix } from "@/lib/rbac-server";
import { getLiveUserNotificationFlags } from "@/lib/notification-prefs-server";

const inter = localFont({
  src: "./fonts/InterVariable.woff2",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Đại Phát - Phần mềm Quản lý Đào tạo",
  description: "Hệ thống quản lý trung tâm đào tạo lái xe",
  other: {
    "zalo-platform-site-verification": "EF-7ABoF10Xs-j4KjUTHDsZMvW24e39MCpWu",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [session, rbacMatrix] = await Promise.all([
    getSession(),
    getLiveRbacMatrix(),
  ]);
  const notifFlags = session ? await getLiveUserNotificationFlags(session) : null;

  return (
    <html lang="vi" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var s=parseFloat(localStorage.getItem('dp_ui_scale')||'');if(s>=0.9&&s<=1.35)document.documentElement.style.setProperty('--ui-scale',String(s));}catch(e){}`,
          }}
        />
      </head>
      <body className={`${inter.className} bg-slate-50 text-slate-900`}>
        <Suspense fallback={<div className="min-h-screen bg-slate-50">{children}</div>}>
          <AppShell
            user={session}
            initialRbacMatrix={rbacMatrix}
            initialNotifFlags={notifFlags}
          >
            {children}
          </AppShell>
        </Suspense>
      </body>
    </html>
  );
}

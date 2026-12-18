import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { DESIGN_COOKIE, parseDesign, parseTheme, THEME_COOKIE, themeBackgrounds } from "@/lib/theme";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/service-worker-register";

export const metadata: Metadata = {
  title: "우리집 가계부",
  description: "부부가 함께 쓰는 공동 가계부",
  applicationName: "우리집 가계부",
  appleWebApp: { capable: true, title: "가계부", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

async function readTheme() {
  return parseTheme((await cookies()).get(THEME_COOKIE)?.value);
}

export async function generateViewport(): Promise<Viewport> {
  const theme = await readTheme();
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: theme === "system"
      ? [
          { media: "(prefers-color-scheme: light)", color: themeBackgrounds.light },
          { media: "(prefers-color-scheme: dark)", color: themeBackgrounds.dark },
        ]
      : themeBackgrounds[theme],
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = await readTheme();
  const design = parseDesign((await cookies()).get(DESIGN_COOKIE)?.value);
  return (
    <html lang="ko" data-theme={theme === "system" ? undefined : theme} data-design={design}>
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-dvh font-sans antialiased">
        <div className="status-bar-fill" aria-hidden="true" />
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}

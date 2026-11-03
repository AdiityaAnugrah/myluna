import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import "./interface.css";
import { Providers } from "@/lib/providers";
import { Toaster } from "@/components/ui/sonner";
import { FaviconAnimator } from "@/components/layout/FaviconAnimator";

const inter = Inter({
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Lunarea - Sistem Manajemen Lunarea",
  description: "Sistem Aplikasi Manajemen Lunarea & Inventaris Modern",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body className={`${inter.className} myluna-app antialiased`} suppressHydrationWarning>
        <Providers>
          <FaviconAnimator />
          {children}
          <Toaster richColors closeButton position="top-right" />
        </Providers>
      </body>
    </html>
  );
}

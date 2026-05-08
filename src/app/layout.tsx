import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ThesisAI - Permanent AI Stock Analyst",
  description: "Institutional-grade stock analysis powered by AI and SEC filings. Get cited, hallucination-free insights.",
  keywords: ["stock analysis", "SEC filings", "AI analyst", "investment research", "10-K", "10-Q"],
  authors: [{ name: "ThesisAI Team" }],
  openGraph: {
    title: "ThesisAI - Permanent AI Stock Analyst",
    description: "Your personal AI analyst that compounds knowledge from SEC filings",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={inter.className}>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
